#!/usr/bin/env node
// Gera public/data/*.json a partir das fontes brutas em data/raw/ (rode scripts/fetch-data.sh antes) e das
// traduções para português em data/pt/. O app é só japonês e português: o inglês das fontes fica aqui dentro, para
// ligar frases e comparar sentidos, e nada dele vai para a saída.
//
// Saída:
//   public/data/words.json  dicionário compacto: palavras JLPT + toda palavra citada nas frases
//   public/data/n5.json ... n1.json  frases segmentadas e itens de cloze de cada nível
//   public/data/meta.json   contagens e créditos das fontes
//
// Fontes: Tatoeba (CC-BY 2.0 FR), JMdict/EDRDG via jmdict-simplified (CC-BY-SA 4.0),
// listas JLPT de Jonathan Waller (CC-BY) com IDs do JMdict por yomitan-jlpt-vocab (CC-BY-SA 4.0).

import { createReadStream, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { NO_PORTUGUESE, NOT_LISTED, NOT_THIS_WORD, READING, RIGHT_ENTRY, SKIP, WEAK } from "./revisao.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const RAW = join(root, "data", "raw");
const OUT = join(root, "public", "data");

const SENTENCES_PER_WORD = { 5: 4, 4: 4, 3: 3, 2: 3, 1: 3 };
const MIN_LEN = 4;
const MAX_LEN = 36;
const HOMOPHONES_PER_WORD = 6;
/** Assuntos que não cabem num exercício: as frases saem do corpus. */
const SKIP_RE = /セックス|レイプ|ポルノ|強姦|売春|性交|オナニー|エロ|朝立ち|アソコ|ホモ/;

// ---------------------------------------------------------------- kana

const KANJI_RE = /[\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF々〆ヵヶ]/;
const ONLY_KANA_RE = /^[\u3041-\u3096\u309D\u309E\u30A1-\u30FA\u30FC\u30FD\u30FE]+$/;

const hasKanji = (text) => KANJI_RE.test(text);
const isKana = (text) => ONLY_KANA_RE.test(text) && !hasKanji(text);

function toHiragana(text) {
  let out = "";
  for (const ch of text) {
    const code = ch.codePointAt(0);
    out += code >= 0x30a1 && code <= 0x30f6 ? String.fromCodePoint(code - 0x60) : ch;
  }
  return out;
}

// ---------------------------------------------------------------- io

function need(file) {
  const path = join(RAW, file);
  if (!existsSync(path)) {
    console.error(`Falta ${path}. Rode scripts/fetch-data.sh primeiro.`);
    process.exit(1);
  }
  return path;
}

async function eachLine(file, onLine) {
  const rl = createInterface({ input: createReadStream(need(file), "utf8"), crlfDelay: Infinity });
  for await (const line of rl) if (line) onLine(line);
}

async function readPairs(file, onPair) {
  await eachLine(file, (line) => {
    const tab = line.indexOf("\t");
    onPair(Number(line.slice(0, tab)), Number(line.slice(tab + 1)));
  });
}

// ---------------------------------------------------------------- português

/** Arquivo de data/pt/: ID, texto em japonês e tradução, separados por tab. */
function readPortuguese(file) {
  const lines = readFileSync(join(root, "data", "pt", file), "utf8").trim().split("\n");
  return new Map(lines.map((line) => line.split("\t")).map(([id, japanese, portuguese]) => [Number(id), { japanese, portuguese }]));
}

/** Significados das palavras, pelo ID do JMdict, que não tem português. */
const meanings = readPortuguese("palavras.tsv");
/** Traduções feitas para o app, pelo ID do Tatoeba. Valem mais que as de lá. */
const translated = readPortuguese("frases.tsv");

// ---------------------------------------------------------------- JMdict

console.time("jmdict");
const jmdict = JSON.parse(readFileSync(need("jmdict-eng.json"), "utf8"));
const entries = new Map();
const byKanji = new Map();
const byKana = new Map();
const byReading = new Map();

const push = (map, key, value) => {
  const list = map.get(key);
  if (list) list.push(value);
  else map.set(key, [value]);
};

const BAD_FORM = new Set(["rK", "iK", "oK", "sK", "ateji"]);
const BAD_KANA = new Set(["ik", "ok", "sk"]);

for (const word of jmdict.words) {
  const id = Number(word.id);
  entries.set(id, word);
  for (const k of word.kanji) push(byKanji, k.text, id);
  for (const k of word.kana) {
    push(byKana, k.text, id);
    push(byReading, toHiragana(k.text), id);
  }
}
console.timeEnd("jmdict");

const isCommon = (entry) => entry.kanji.some((k) => k.common) || entry.kana.some((k) => k.common);

/** Leituras que valem para a forma `form` de uma entrada, na ordem do JMdict. */
function readingsFor(entry, form) {
  const out = [];
  for (const kana of entry.kana) {
    if (kana.tags.some((tag) => BAD_KANA.has(tag))) continue;
    const applies = kana.appliesToKanji.includes("*") || kana.appliesToKanji.includes(form) || !hasKanji(form);
    if (applies) out.push(kana.text);
  }
  if (!out.length && entry.kana[0]) out.push(entry.kana[0].text);
  return out;
}

/** Formas em kanji que alguém de fato usa: sem as raras, irregulares ou só de busca. 頑張る é ateji, mas comum. */
const realKanji = (entry) => entry.kanji.filter((k) => k.common || !k.tags.some((tag) => BAD_FORM.has(tag)));

const displayKanji = (entry) => realKanji(entry)[0]?.text ?? "";

const posOf = (entry) => (entry.sense[0]?.partOfSpeech ?? []).join(",");
const usuallyKana = (entry) => (entry.sense[0]?.misc ?? []).includes("uk");

// ---------------------------------------------------------------- JLPT

const jlpt = new Map(); // id -> { level, kana, kanji }

const kanjiIn = (text) => [...text].filter(hasKanji);

/** As listas trazem leituras raras (墓地 はかち): se o JMdict marca outra como comum, vale ela. */
function usualReading(entry, kana, kanji) {
  const valid = readingsFor(entry, kanji);
  const common = entry.kana.filter((k) => k.common && valid.includes(k.text)).map((k) => k.text);
  if (common.length) return common.includes(kana) ? kana : common[0];
  return valid.includes(kana) ? kana : (valid[0] ?? kana);
}

/** Também trazem okurigana antiga (曲る, 終る): vale a forma comum com mais kanji iguais aos da lista. */
function usualKanji(entry, kanji, kana) {
  const fits = (k) => readingsFor(entry, k.text).includes(kana);
  const form = entry.kanji.find((k) => k.text === kanji);
  if (form?.common) return kanji;
  const common = entry.kanji.filter((k) => k.common && fits(k));
  const irregular = !form || form.tags.some((tag) => tag === "io" || BAD_FORM.has(tag));
  const options = common.length ? common : irregular ? realKanji(entry).filter(fits) : [];
  const shared = (k) => kanjiIn(k.text).filter((sign) => kanji.includes(sign)).length;
  return options.reduce((best, k) => (!best || shared(k) > shared(best) ? k : best), undefined)?.text ?? kanji;
}

for (const level of [5, 4, 3, 2, 1]) {
  const text = readFileSync(need(`jlpt-n${level}.csv`), "utf8").trim().split("\n").slice(1);
  for (const line of text) {
    const [seq, kana, kanji] = line.split(",");
    const id = RIGHT_ENTRY[seq] ?? Number(seq);
    if (!id || !entries.has(id)) continue;
    const easier = jlpt.get(id);
    if (easier) {
      // A mesma palavra em dois níveis fica no mais fácil, mas a linha dele pode não trazer o kanji.
      if (!easier.kanji && kanji && easier.kana === kana) easier.kanji = kanji;
      continue;
    }
    jlpt.set(id, { level, kana, kanji: kanji ?? "" });
  }
}
/** 四月, e não ４月: um número não serve de resposta. */
const writtenForm = (entry) => {
  const forms = realKanji(entry).filter((k) => !/\p{Nd}/u.test(k.text));
  return (forms.find((k) => k.common) ?? forms[0])?.text ?? "";
};
for (const [level, ids] of Object.entries(NOT_LISTED)) {
  for (const id of ids) {
    if (jlpt.has(id)) console.warn(`NOT_LISTED: a palavra ${id} já está numa lista`);
    else jlpt.set(id, { level: Number(level), kana: "", kanji: usuallyKana(entries.get(id)) ? "" : writtenForm(entries.get(id)) });
  }
}
for (const [id, info] of jlpt) {
  const entry = entries.get(id);
  if (!info.kanji && !usuallyKana(entry)) info.kanji = realKanji(entry).find((k) => k.common)?.text ?? "";
  info.kana = usualReading(entry, info.kana, info.kanji);
  if (info.kanji) info.kanji = usualKanji(entry, info.kanji, info.kana);
}
console.log(`JLPT: ${jlpt.size} palavras ligadas ao JMdict`);

// ---------------------------------------------------------------- Tatoeba

console.time("tatoeba");
const jpn = new Map();
await eachLine("jpn_sentences.tsv", (line) => {
  const [id, , text] = line.split("\t");
  jpn.set(Number(id), text);
});

// Uma frase pode ter mais de uma linha no índice (uma por tradução). Só a primeira conta, senão as
// posições das palavras de uma linha apontariam para a segmentação da outra.
const indices = [];
const indexedIds = new Set();
await eachLine("jpn_indices.csv", (line) => {
  const [idText, meaning, bline] = line.split("\t");
  const id = Number(idText);
  if (!jpn.has(id) || indexedIds.has(id)) return;
  indexedIds.add(id);
  indices.push({ id, meaning: Number(meaning), bline });
});

const jpnEng = new Map();
await readPairs("jpn-eng_links.tsv", (j, e) => {
  if (indexedIds.has(j)) push(jpnEng, j, e);
});
const jpnPor = new Map();
await readPairs("jpn-por_links.tsv", (j, p) => {
  if (indexedIds.has(j)) push(jpnPor, j, p);
});

// Do inglês só interessam os links: ele é a ponte entre uma frase japonesa e uma portuguesa.
const bridges = new Set(indices.flatMap((row) => [row.meaning, ...(jpnEng.get(row.id) ?? [])]));
const engPor = new Map();
await readPairs("eng-por_links.tsv", (e, p) => {
  if (bridges.has(e)) push(engPor, e, p);
});

const porNeeded = new Set();
for (const list of jpnPor.values()) list.forEach((p) => porNeeded.add(p));
for (const list of engPor.values()) list.forEach((p) => porNeeded.add(p));

const por = new Map();
await eachLine("por_sentences.tsv", (line) => {
  const tab = line.indexOf("\t");
  const id = Number(line.slice(0, tab));
  if (porNeeded.has(id)) por.set(id, line.slice(line.indexOf("\t", tab + 1) + 1));
});
console.timeEnd("tatoeba");

const bump = (map, key) => map.set(key, (map.get(key) ?? 0) + 1);

/**
 * Tradução da frase. No Tatoeba, poucas ligam o japonês direto ao português: as outras passam pelo inglês. Cada
 * caminho até a mesma frase em português conta como confirmação, e o direto vale um pouco mais. `proof` é a soma, ou
 * 0 quando só existe a tradução feita para o app.
 */
function translate(row) {
  const votes = new Map();
  const vote = (id, weight) => por.has(id) && votes.set(id, (votes.get(id) ?? 0) + weight);
  for (const e of new Set([row.meaning, ...(jpnEng.get(row.id) ?? [])])) for (const p of engPor.get(e) ?? []) vote(p, 1);
  for (const p of jpnPor.get(row.id) ?? []) vote(p, 1.5);
  if (NO_PORTUGUESE.has(row.id)) votes.clear();
  const [best, proof] = [...votes].reduce((top, entry) => (entry[1] > top[1] ? entry : top), [undefined, 0]);
  const own = translated.get(row.id);
  // A frase pode ter mudado no Tatoeba depois de traduzida: aí a tradução não vale mais.
  return { pt: own?.japanese === jpn.get(row.id) ? own.portuguese : por.get(best), proof };
}

// ---------------------------------------------------------------- tokens

const TOKEN_RE = /^([^(\[{~]+)(?:\(([^)]*)\))?(?:\[(\d+)\])?(?:\{([^}]*)\})?(?:\{[^}]*\})?(~)?$/;

function parseToken(raw) {
  const m = raw.match(TOKEN_RE);
  if (!m) return null;
  const [, head, paren, , surface, checked] = m;
  const seq = paren?.startsWith("#") ? Number(paren.slice(1)) : undefined;
  const reading = paren && !paren.startsWith("#") ? paren : undefined;
  return { head, reading, seq, surface: surface ?? head, checked: Boolean(checked) };
}

function resolveEntry(token) {
  if (token.seq && entries.has(token.seq)) return token.seq;
  const candidates = [...new Set([...(byKanji.get(token.head) ?? []), ...(byKana.get(token.head) ?? [])])];
  if (!candidates.length) return undefined;
  let best;
  let bestScore = -Infinity;
  for (const id of candidates) {
    const entry = entries.get(id);
    const readings = readingsFor(entry, token.head).map(toHiragana);
    if (token.reading && !readings.includes(toHiragana(token.reading))) continue;
    const form = entry.kanji.find((k) => k.text === token.head) ?? entry.kana.find((k) => k.text === token.head);
    let score = 0;
    if (hasKanji(token.head)) {
      if (jlpt.has(id)) score += 4;
      if (form?.common) score += 2;
      if (isCommon(entry)) score += 1;
      if (entry.kanji[0]?.text === token.head) score += 1;
    } else {
      // O índice do Tatoeba usa a forma em kanji quando o dicionário tem uma. Um título em kana
      // aponta para palavras escritas em kana: partículas (は, を), katakana ou termos "uk".
      const kanji = realKanji(entry);
      if (!kanji.length) score += 10;
      else if (usuallyKana(entry)) score += 5;
      if (kanji.some((k) => k.common)) score -= 3;
      if (form?.common) score += 2;
      if (jlpt.has(id)) score += 1;
      if (entry.kana[0]?.text === token.head) score += 1;
    }
    if (score > bestScore) {
      bestScore = score;
      best = id;
    }
  }
  return best;
}

/** 何 se lê なん antes de だ, で, と, の, な e て, mas o índice e a transcrição automática costumam trazer なに. */
const NANI = 1577100;
const NAN = 2846738;
const saysNan = (surface, next) => surface === "何" && /^[だでとのなて]/.test(next);

/**
 * Quantas letras do んです ou do んだ explicativo o índice juntou à palavra: 持ってるん é 持ってる e んです. O んだ
 * do passado (読んだ) e o ん de negação (知りません, わからん) ficam.
 */
function explanatory(surface, entry, next) {
  const classes = entry ? classesOf(entry) : "";
  if (!/(^|,)(v[1-5kz]|vs-|adj-i)/.test(classes)) return 0;
  const before = /(^|,)v5[nbm]/.test(classes) ? /(?:[てで]い?る|ない|んだ)(んだ?)$/ : /[るうくぐすつぬぶむいただ](んだ?)$/;
  const tail = surface.match(before)?.[1] ?? "";
  return tail === "ん" && !/^[でだ]/.test(next) ? 0 : tail.length;
}

/** Leitura de `surface` a partir da forma de dicionário `head` lida como `reading`. */
function alignReading(head, reading, surface) {
  if (surface === head) return reading;
  // 来る muda a leitura do próprio kanji (くる, きた, こない), sozinho ou em compostos como 持って来る.
  if (head.endsWith("来る") && toHiragana(reading).endsWith("くる")) {
    const before = head.slice(0, -2);
    if (!surface.startsWith(`${before}来`)) return undefined;
    const rest = surface.slice(before.length + 1);
    if (rest && !isKana(rest)) return undefined;
    const ko = /^(な(?!さい|が)|よ|ら|さ|い)/.test(rest);
    const ku = /^(る|れ)/.test(rest);
    return reading.slice(0, -2) + (ko ? "こ" : ku ? "く" : "き") + rest;
  }
  let prefix = 0;
  while (prefix < head.length && prefix < surface.length && head[prefix] === surface[prefix]) prefix++;
  if (prefix === 0) return undefined;
  const headTail = head.slice(prefix);
  const surfaceTail = surface.slice(prefix);
  if ((headTail && !isKana(headTail)) || (surfaceTail && !isKana(surfaceTail))) return undefined;
  const hira = toHiragana(reading);
  const tail = toHiragana(headTail);
  if (!hira.endsWith(tail)) return undefined;
  const stem = reading.slice(0, reading.length - headTail.length);
  if (!stem) return undefined;
  return stem + surfaceTail;
}

const sameKana = (a, b) => toHiragana(a) === toHiragana(b);
const classesOf = (entry) => entry.sense.flatMap((sense) => sense.partOfSpeech).join(",");
const inflects = (entry) => /(^|,)(v[1-5kz]|vs-|adj-i|aux|cop)/.test(classesOf(entry));

/** Parte da leitura que não muda na flexão: たべ em たべる, たっ em たっする, nada em する e くる. */
function stemOf(entry, kana) {
  const classes = classesOf(entry);
  if (/(^|,)(vk|vs-i)/.test(classes)) return "";
  if (/(^|,)(vs-s|vz)/.test(classes)) return kana.slice(0, -2);
  return inflects(entry) ? kana.slice(0, -1) : kana;
}

/** O trecho em kana começa como esta leitura da palavra? O prefixo de cortesia não conta. */
function startsLike(entry, spoken, reading) {
  const stem = toHiragana(stemOf(entry, reading));
  const kana = toHiragana(spoken);
  return kana.startsWith(stem) || (/^[おご]/.test(kana) && kana.slice(1).startsWith(stem));
}

/**
 * O trecho serve de lacuna para a palavra? "１つ" e "㌘" não dão resposta em kana ou kanji, e depois de um
 * número só servem contadores (万人 em "３万人" é outra palavra). Um trecho em kana precisa começar como alguma
 * leitura dela: o índice liga あかして a 侵す e いる a 居る (おる).
 */
function belongs(entry, { text, counted }) {
  if (![...text].every((ch) => hasKanji(ch) || isKana(ch))) return false;
  if (counted && !/(^|,)(ctr|num|suf|n-suf|pref)/.test(classesOf(entry))) return false;
  return hasKanji(text) || entry.kana.some((k) => startsLike(entry, text, k.text));
}

const commonPrefix = (a, b) => {
  let size = 0;
  while (size < a.length && a[size] === b[size]) size++;
  return size;
};

/** Leituras possíveis do trecho, cada uma com a leitura de dicionário de onde veio: かえった de かえる. */
function surfaceReadings(token, id) {
  const entry = id ? entries.get(id) : undefined;
  // A forma mais próxima do texto vem primeiro: 現われた se alinha com 現われる, não com 現れる.
  const plain = token.surface.replace(/^[おご](?=.)/, "");
  const near = (form) => (form === token.surface || form === plain ? Infinity : Math.max(commonPrefix(form, token.surface), commonPrefix(form, plain)));
  const forms = [...new Set([token.head, ...(entry?.kanji.map((k) => k.text) ?? [])])].sort((a, b) => near(b) - near(a));
  const out = [];
  for (const form of forms) {
    if (!hasKanji(form)) continue;
    // Um substantivo não flexiona: 笑った não é 笑い.
    if (entry && !inflects(entry) && !token.surface.startsWith(form) && !plain.startsWith(form)) continue;
    const readings = token.reading ? [token.reading] : entry ? readingsFor(entry, form) : [];
    for (const r of readings) {
      // お祭り vem de 祭り: o prefixo de cortesia sai para alinhar e volta na leitura.
      const polite = /^[おご]/.test(token.surface) && !/^[おご]/.test(form) ? token.surface[0] : "";
      const stem = alignReading(form, r, token.surface.slice(polite.length));
      const kana = stem && polite + stem;
      if (kana && isKana(kana) && !out.some((other) => other.kana === kana)) out.push({ kana, base: r });
    }
    if (out.length) break;
  }
  return out;
}

// ---------------------------------------------------------------- transcrições

/**
 * O Tatoeba publica a leitura de cada frase: "[場所|ば|しょ]は". As revisadas por pessoas corrigem a do
 * dicionário, que não vê o contexto (何 é なん em 何階). As automáticas erram bastante (金 como きん) e só
 * servem para levantar suspeita.
 */
const heard = new Map(); // id -> { parts, human }
await eachLine("jpn_transcriptions.tsv", (line) => {
  const [idText, , , reviewer, text] = line.split("\t");
  const id = Number(idText);
  if (!indexedIds.has(id)) return;
  const parts = [];
  for (const [, base, kana, plain] of text.matchAll(/\[([^|\]]+)\|([^\]]*)\]|([^[]+)/g)) {
    parts.push(plain ? { base: plain } : { base, kana: kana.split("|") });
  }
  if (parts.map((part) => part.base).join("") === jpn.get(id)) heard.set(id, { parts, human: Boolean(reviewer) });
});

/** Leitura transcrita do trecho [from, to), quando os limites dele batem com os da transcrição. */
function heardAt(transcript, from, to) {
  let start = 0;
  let out = "";
  for (const { base, kana } of transcript?.parts ?? []) {
    const a = Math.max(from - start, 0);
    const b = Math.min(to - start, base.length);
    start += base.length;
    if (a >= b) continue;
    if (!kana) out += base.slice(a, b);
    else if (kana.length === base.length) out += kana.slice(a, b).join("");
    else if (a === 0 && b === base.length) out += kana.join("");
    else return undefined;
  }
  return isKana(out) ? out : undefined;
}

// ---------------------------------------------------------------- frases

console.time("frases");

/** Quantas vezes as pessoas leram cada trecho de cada jeito, para medir a confiança nas leituras. */
const saidAs = new Map(); // "trecho|leitura" -> vezes
const said = new Map(); // "trecho" -> vezes
const usage = new Map(); // word id -> Map(leitura de dicionário -> vezes)
const countUse = (id, kana) => bump(usage.get(id) ?? usage.set(id, new Map()).get(id), kana);

/** Antes de um trecho, indica que ele pode ser sufixo de um composto: 輸入+車, トム+君, 3+本. */
const GLUE_RE = /[\p{Script=Han}\p{Script=Katakana}ー々0-9０-９A-Za-zＡ-Ｚａ-ｚ]/u;

const parsed = [];
for (const row of indices) {
  const text = jpn.get(row.id);
  const length = [...text].length;
  if (length < MIN_LEN || length > MAX_LEN || SKIP_RE.test(text) || SKIP.has(row.id)) continue;
  const transcript = heard.get(row.id);
  const pieces = [];
  let cursor = 0;
  for (const raw of row.bline.split(" ")) {
    const token = raw && parseToken(raw);
    if (!token?.surface) continue;
    const nan = saysNan(token.surface, text.slice(text.indexOf(token.surface, cursor) + 1));
    if (nan) token.reading = undefined;
    const pointed = resolveEntry(token);
    const found = nan && pointed === NANI ? NAN : pointed;
    const id = NOT_THIS_WORD.has(`${row.id}:${found}`) ? undefined : found;
    // O índice às vezes junta o よう seguinte: きたよう é きた e よう.
    if (/.[ただ]よう$/.test(token.surface) && !entries.get(id)?.kana.some((k) => k.text === token.surface)) token.surface = token.surface.slice(0, -2);
    const at = text.indexOf(token.surface, cursor);
    if (at === -1) continue;
    const extra = explanatory(token.surface, entries.get(id), text.slice(at + token.surface.length));
    if (extra) token.surface = token.surface.slice(0, -extra);
    if (at > cursor) pieces.push({ text: text.slice(cursor, at) });
    cursor = at + token.surface.length;
    const piece = { text: token.surface, id, checked: token.checked, counted: /[0-9０-９]/.test(text[at - 1] ?? "") };
    if (hasKanji(token.surface)) {
      piece.head = token.head;
      piece.glued = GLUE_RE.test(text[at - 1] ?? "") || hasKanji(text[cursor] ?? "");
      piece.readings = surfaceReadings(token, id);
      piece.heard = nan ? undefined : heardAt(transcript, at, cursor);
      if (piece.heard && transcript.human) {
        bump(said, token.surface);
        bump(saidAs, `${token.surface}|${toHiragana(piece.heard)}`);
        const base = piece.readings.find((reading) => sameKana(reading.kana, piece.heard))?.base;
        if (id && base && !piece.counted) countUse(id, base);
      }
    } else if (id) {
      const base = entries.get(id).kana.filter((k) => sameKana(token.surface.slice(0, k.text.length), k.text)).sort((a, b) => b.text.length - a.text.length)[0];
      if (base) countUse(id, base.text);
    }
    pieces.push(piece);
  }
  if (cursor < text.length) pieces.push({ text: text.slice(cursor) });
  parsed.push({ row, text, length, pieces, human: Boolean(transcript?.human) });
}

// As frases mostram a leitura que as pessoas usam: 毎月 é まいつき em todas, e a lista do JLPT traz まいげつ.
// Sem amostra, vale a primeira do JMdict, que é a mais comum.
for (const [id, info] of jlpt) {
  const [main] = readingsFor(entries.get(id), info.kanji);
  const counts = usage.get(id) ?? new Map([[main, 1]]);
  const [top, times] = [...counts].sort((a, b) => b[1] - a[1])[0];
  const share = times / [...counts.values()].reduce((sum, count) => sum + count, 0);
  if (sameKana(top, main) ? share >= 0.7 || !counts.has(info.kana) : times >= 4 && share >= 0.9) info.kana = top;
  if (READING[id]) info.kana = READING[id];
}

const unvoiced = (kana) => toHiragana(kana).normalize("NFD").replace(/[\u3099\u309A]/g, "");

/** A leitura revisada pode ter erro de digitação (一本 いちほん): só vale se outra fonte a confirma. */
function plausible(surface, kana, readings) {
  if (readings.some((reading) => unvoiced(reading.kana) === unvoiced(kana))) return true;
  if ((saidAs.get(`${surface}|${toHiragana(kana)}`) ?? 0) >= 3) return true;
  return (byKanji.get(surface) ?? []).some((id) => readingsFor(entries.get(id), surface).some((other) => sameKana(other, kana)));
}

/** Outra palavra comum tem a mesma escrita e outra leitura? 十日 só pode ser とおか, 予言 pode ser よげん. */
function hasRival({ head, id }) {
  return (byKanji.get(head) ?? []).some((other) => {
    if (other === id) return false;
    const entry = entries.get(other);
    const valid = readingsFor(entry, head);
    return realKanji(entry).some((k) => k.text === head) && entry.kana.some((k) => k.common && valid.includes(k.text));
  });
}

/** A automática discorda do dicionário. Ele ainda vale se as pessoas leem assim em outras frases. */
function trusted(piece, kana) {
  const total = said.get(piece.text) ?? 0;
  const agreed = saidAs.get(`${piece.text}|${toHiragana(kana)}`) ?? 0;
  return total >= 5 || (total && !agreed) ? agreed / total >= 0.9 : !hasRival(piece);
}

/**
 * Decide a leitura de um trecho. `sure` diz se dá para confiar nela. `fit` diz se ele serve de lacuna para a
 * palavra do índice: 2 serve, 1 só se faltar frase, 0 não serve (入れる lido はいれる é outra palavra).
 */
function settle(piece, human) {
  const { text, readings, heard: kana, glued } = piece;
  const options = readings.map((reading) => reading.kana);
  if (!kana) return { options, sure: options.length > 0, fit: 2 };
  const match = options.find((option) => sameKana(option, kana));
  const voiced = !match && options.some((option) => unvoiced(option) === unvoiced(kana));
  const first = (reading) => [reading, ...options.filter((option) => option !== reading)];
  if (human) {
    if (match) return { options: first(match), sure: true, fit: 2 };
    return plausible(text, kana, readings) ? { options: first(kana), sure: true, fit: voiced ? 1 : 0 } : { options, sure: false, fit: 0 };
  }
  // Num composto a primeira sílaba pode ficar sonora: 箱 é ばこ em 本箱, 型 é がた em 血液型.
  if (glued && voiced) return { options: first(kana), sure: true, fit: 1 };
  if (match) return { options: glued && unvoiced(match) === unvoiced(options[0]) ? first(match) : options, sure: true, fit: 2 };
  if (!options.length || !trusted(piece, options[0])) return { options, sure: false, fit: 0 };
  return glued ? { options, sure: false, fit: hasRival(piece) ? 0 : 1 } : { options, sure: true, fit: 2 };
}

/**
 * Um contador em は, ひ, ふ ou ほ muda de som conforme o número: いっぽん, さんぼん, よんぷん. As leituras
 * automáticas ignoram isso.
 */
function soundChange(number, counter) {
  if (!/^[本匹杯泊発分]/.test(counter)) return "";
  const onlyP = /^[泊発分]/.test(counter);
  if (/[一六八十百168]$|[^0]0{1,2}$/.test(number)) return "\u309A";
  if (/[三何3]$/.test(number)) return onlyP ? "\u309A" : "\u3099";
  if (/[四4]$/.test(number)) return onlyP ? "\u309A" : "";
  return /[千万]$/.test(number) && !onlyP ? "\u3099" : "";
}
function fixCounters(tokens) {
  tokens.forEach((token, index) => {
    const number = tokens[index - 1];
    if (!number || !/^[はひふほ]/.test(token[1] ?? "")) return;
    const mark = soundChange(number[0].normalize("NFKC"), token[0]);
    if (!mark) return;
    token[1] = (token[1][0] + mark).normalize("NFC") + token[1].slice(1);
    // O número também encurta: いち vira いっ, e じゅう, じゅっ.
    if (mark === "\u309A") number[1] &&= number[1].replace(/(い|は)ち$/, "$1っ").replace(/ろく$/, "ろっ").replace(/(じゅ)う$|(ひゃ)く$/, "$1$2っ");
  });
}

const sentences = new Map(); // id -> sentence
const frequency = new Map(); // word id -> ocorrências no corpus
const candidates = new Map(); // word id -> [{ sid, index, checked, fit, same, weak }]

for (const { row, text, length, pieces, human } of parsed) {
  const { pt, proof } = translate(row);
  const tokens = [];
  const targets = [];
  let typable = true;
  let doubts = 0;
  let resolved = 0;
  for (const piece of pieces) {
    if (piece.id === undefined && !piece.readings && piece.checked === undefined) {
      if (hasKanji(piece.text)) typable = false;
      tokens.push([piece.text]);
      continue;
    }
    const { options, sure, fit } = piece.readings ? settle(piece, human) : { options: [""], sure: true, fit: 2 };
    if (!options.length) typable = false;
    if (!sure) doubts++;
    const item = [piece.text, options[0] ?? null, piece.id ?? 0];
    if (options.length > 1) item.push(options.slice(1));
    tokens.push(item);
    if (!piece.id) continue;
    resolved++;
    bump(frequency, piece.id);
    const info = jlpt.get(piece.id);
    if (info && fit && belongs(entries.get(piece.id), piece)) {
      // Melhor a frase em que a palavra soa como no verbete: 歪む com ゆがんだ antes de いがんだ.
      const entry = entries.get(piece.id);
      const usual = startsLike(entry, options[0] || piece.text, info.kana);
      // E escrita como no verbete: 終わった antes de 終った, なる antes de 成る.
      const written = stemOf(entry, usuallyKana(entry) || !info.kanji ? info.kana : info.kanji);
      const same = piece.text.startsWith(written) || piece.text.slice(1).startsWith(written);
      // 短すぎる e 大きさ deixam na lacuna só um pedaço do adjetivo, 短 ou 大き.
      const bare = /(^|,)adj-i/.test(classesOf(entry)) && [info.kanji, info.kana].some((form) => form && piece.text === stemOf(entry, form));
      targets.push({ id: piece.id, index: tokens.length - 1, checked: piece.checked, fit: usual ? fit : 1, same, bare });
    }
  }
  // Uma frase sem português conta na frequência das palavras, mas não entra no app.
  if (!resolved || !pt) continue;
  fixCounters(tokens);

  sentences.set(row.id, { id: row.id, jp: text, pt, t: tokens, ty: typable && !doubts ? 1 : 0, length, doubts, human, proof });
  const seen = new Set();
  for (const target of targets) {
    if (seen.has(target.id)) continue;
    seen.add(target.id);
    const { index, checked, fit, same, bare } = target;
    // Encurtado, o número não serve de lacuna: em 一本, a resposta seria "いっ".
    if (/っ$/.test(tokens[index][1] ?? "")) continue;
    const weak = bare || WEAK.has(`${row.id}:${target.id}`);
    push(candidates, target.id, { sid: row.id, index, checked, fit, same, weak });
  }
}
console.timeEnd("frases");
console.log(`frases úteis: ${sentences.size}`);

function sentenceScore(sentence, candidate, level) {
  let score = Math.abs(sentence.length - 14) * 0.25;
  // As traduções do Tatoeba vêm antes, e mais ainda as que têm confirmação.
  score += sentence.proof ? -Math.min(sentence.proof - 1, 2) : 3;
  if (!sentence.ty) score += 2.5;
  score += sentence.doubts * 3;
  if (!sentence.human) score += 0.5;
  if (candidate.checked) score -= 2;
  if (candidate.fit < 2) score += 4;
  if (!candidate.same) score += 2;
  if (candidate.weak) score += 8;
  for (const token of sentence.t) {
    const id = token[2];
    if (token.length === 1) {
      if (hasKanji(token[0])) score += 2;
      continue;
    }
    if (!id) {
      score += 1;
      continue;
    }
    const info = jlpt.get(id);
    if (info && info.level < level) score += (level - info.level) * 0.8;
    if (!info && hasKanji(token[0])) score += 1.2;
  }
  return score;
}

// ---------------------------------------------------------------- níveis

mkdirSync(OUT, { recursive: true });
const referenced = new Set();
/** Palavras sem significado em data/pt/palavras.tsv: ficam fora do app. */
const untranslated = new Set();
const isKnown = (id) => meanings.has(id) || !untranslated.add(id);
const levelStats = {};
const coverage = {}; // nível -> [id, vezes nas frases]
const typableStats = {};

for (const level of [5, 4, 3, 2, 1]) {
  const words = [...jlpt.entries()].filter(([id, info]) => info.level === level && isKnown(id)).map(([id]) => id);
  const items = [];
  const chosen = new Map();
  for (const id of words) {
    const list = candidates.get(id);
    if (!list?.length) continue;
    const ranked = list
      .map((candidate) => ({ candidate, score: sentenceScore(sentences.get(candidate.sid), candidate, level) }))
      .sort((a, b) => a.score - b.score);
    const picked = [];
    const texts = new Set();
    for (const { candidate } of ranked) {
      const sentence = sentences.get(candidate.sid);
      if (texts.has(sentence.jp)) continue;
      texts.add(sentence.jp);
      picked.push([candidate.sid, candidate.index]);
      chosen.set(candidate.sid, sentence);
      if (picked.length >= SENTENCES_PER_WORD[level]) break;
    }
    items.push({ w: id, s: picked, f: frequency.get(id) ?? 0 });
  }
  items.sort((a, b) => b.f - a.f || a.w - b.w);
  const out = [...chosen.values()].map(({ id, jp, pt, t, ty }) => ({ id, jp, pt, t, ty }));
  for (const token of out.flatMap((sentence) => sentence.t)) {
    if (!token[2]) continue;
    if (isKnown(token[2])) referenced.add(token[2]);
    else token[2] = 0;
  }
  for (const item of items) delete item.f;
  const uses = new Map();
  for (const [, , id] of out.flatMap((sentence) => sentence.t)) if (id) uses.set(id, (uses.get(id) ?? 0) + 1);
  coverage[`n${level}`] = [...uses].sort((a, b) => b[1] - a[1] || a[0] - b[0]);
  writeFileSync(join(OUT, `n${level}.json`), JSON.stringify({ v: 1, level, items, sentences: out }));
  levelStats[`n${level}`] = { words: words.length, items: items.length, sentences: out.length };
  typableStats[`n${level}`] = out.filter((sentence) => sentence.ty).length;
  console.log(`N${level}: ${items.length}/${words.length} palavras com frase, ${out.length} frases`);
}

// ---------------------------------------------------------------- dicionário

const plain = (text) => text.replace(/\([^)]*\)/g, "").replace(/\s+/g, " ").trim().toLowerCase();
const portugueseOf = (id) => meanings.get(id).portuguese.split(";").map(plain);
const englishOf = (id) => entries.get(id).sense.flatMap((sense) => sense.gloss.map((g) => plain(g.text)));

/** Vale o português que a tela mostra. Se uma das palavras não tem, conta qualquer sentido em comum no JMdict. */
function sameMeaning(a, b) {
  const meaningsOf = meanings.has(a) && meanings.has(b) ? portugueseOf : englishOf;
  const own = new Set(meaningsOf(a));
  return meaningsOf(b).some((meaning) => own.has(meaning));
}

/** A escrita também serviria para a palavra: é outra forma dela (鶏 em 鳥) ou tem o mesmo significado (回答 e 解答). */
function alsoFits(form, word) {
  if (entries.get(word.i).kanji.some((k) => k.text === form)) return true;
  return byKanji.get(form).some((id) => readingsFor(entries.get(id), form).some((kana) => sameKana(kana, word.r)) && sameMeaning(id, word.i));
}

/** Outras palavras de mesma leitura, como as que um IME oferece, das mais básicas para as mais raras. */
function homophonesOf(word) {
  const list = (byReading.get(toHiragana(word.r)) ?? []).filter((id) => id !== word.i && isCommon(entries.get(id)));
  const level = (id) => jlpt.get(id)?.level ?? 0;
  const forms = list.sort((a, b) => level(b) - level(a)).map((id) => displayKanji(entries.get(id)));
  return [...new Set(forms)].filter((form) => hasKanji(form) && form !== word.k && !alsoFits(form, word)).slice(0, HOMOPHONES_PER_WORD);
}

/** Outras escritas comuns da palavra: quem digita 御飯 acertou ご飯. */
const otherSpellings = (entry, { k, r }) =>
  realKanji(entry)
    .filter(({ text, common }) => common && text !== k && hasKanji(text) && readingsFor(entry, text).some((kana) => sameKana(kana, r)))
    .map(({ text }) => text);

const words = [];
for (const id of new Set([...jlpt.keys(), ...referenced].filter(isKnown))) {
  const entry = entries.get(id);
  const info = jlpt.get(id);
  const kanji = info ? info.kanji : displayKanji(entry);
  const reading = info ? info.kana : (entry.kana[0]?.text ?? "");
  const word = { i: id, k: kanji, r: reading, g: meanings.get(id).portuguese, p: posOf(entry), l: info?.level ?? 0 };
  if (usuallyKana(entry)) word.u = 1;
  const homophones = info && hasKanji(kanji) ? homophonesOf(word) : [];
  if (homophones.length) word.h = homophones;
  const spellings = otherSpellings(entry, word);
  if (spellings.length) word.x = spellings;
  words.push(word);
}
words.sort((a, b) => a.i - b.i);
writeFileSync(join(OUT, "coverage.json"), JSON.stringify({ v: 1, uses: coverage }));
writeFileSync(join(OUT, "words.json"), JSON.stringify({ v: 1, words }));

const meta = {
  v: 1,
  builtAt: new Date().toISOString().slice(0, 10),
  jmdict: jmdict.version + " / " + jmdict.dictDate,
  levels: levelStats,
  typable: typableStats,
  words: words.length,
  sources: [
    { name: "Tatoeba", url: "https://tatoeba.org", license: "CC-BY 2.0 FR" },
    { name: "JMdict (EDRDG)", url: "https://www.edrdg.org/jmdict/j_jmdict.html", license: "CC-BY-SA 4.0" },
    { name: "jmdict-simplified", url: "https://github.com/scriptin/jmdict-simplified", license: "CC-BY-SA 4.0" },
    { name: "Listas JLPT de Jonathan Waller", url: "http://www.tanos.co.uk/jlpt/", license: "CC-BY" },
    { name: "yomitan-jlpt-vocab", url: "https://github.com/stephenmk/yomitan-jlpt-vocab", license: "CC-BY-SA 4.0" },
  ],
};
writeFileSync(join(OUT, "meta.json"), JSON.stringify(meta, null, 2));
console.log(`dicionário: ${words.length} palavras`);
if (untranslated.size) {
  const list = [...untranslated].map((id) => `${id}\t${displayKanji(entries.get(id)) || entries.get(id).kana[0].text}`);
  console.warn(`${list.length} palavras ficaram de fora por falta de significado em data/pt/palavras.tsv:\n${list.join("\n")}`);
}
