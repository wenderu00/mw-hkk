import type { Dictionary } from "@/lib/data/corpus";
import type { Token, Word } from "@/lib/data/types";
import { isIAdjective, isParticle, isVerb, meaningsOf } from "@/lib/data/words";
import type { CustomSentence } from "@/lib/db";
import { conjugations, type Form } from "@/lib/grammar/conjugate";
import { hasKanji, isKana, toHiragana } from "@/lib/kana";

/** Uma escrita do dicionário. Com `tail`, é uma base que só vale com o que pode vir depois dela: 読み + ます. */
type Entry = { word: Word; reading: string; price: number; tail?: RegExp; open?: boolean };

/**
 * Separa um texto colado em palavras do dicionário. De todas as divisões possíveis fica a mais barata: cada
 * palavra custa 1 mais um preço, que é menor na palavra básica e na escrita de costume. Na dúvida entre duas
 * leituras, o trecho fica sem verbete e não vira lacuna.
 */
export type Lexicon = { entries: Map<string, Entry[]>; longest: number };

// ---------------------------------------------------------------- dicionário

/** Preço por nível do JLPT, de 0 (fora das listas) a 5. */
const LEVEL_PRICE = [0.05, 0.05, 0.045, 0.04, 0.02, 0];
/** Potencial, passiva, causativa e base sem terminação (読み, 書け) são menos comuns. */
const RARE = 0.2;

function priceOf(word: Word, spelling: string) {
  // は, を e に são as peças mais comuns do texto.
  const level = isParticle(word) && word.r.length === 1 ? 0 : LEVEL_PRICE[word.l]!;
  if (hasKanji(spelling)) return level + (word.u ? 0.03 : 0);
  if (!word.k || word.u || isParticle(word)) return level;
  // Palavra que costuma ir em kanji. Em kana, as básicas ainda aparecem, e os verbos mais que os nomes.
  return level + (isVerb(word) ? 0 : 0.5) + (5 - word.l) * 0.3;
}

const NEGATIVE = "な(?:い|かった(?:ら)?|く(?:て|っ?ちゃ)?|ければ|きゃ)|ずに?|ぬ|ねば";
const POLITE = "ま(?:す|した|せん(?:でした)?|しょう)|た(?:い|かった|く(?:て|ない)?)|なさい|ろ";
// 見ていただく é 見て + いただく, e 見たらしい é 見た + らしい.
const AFTER_TE = "(?:い?(?:る|て|な(?:い|かった)|ます|ました|ません)|いた(?!だ|し)|た)?";
const AFTER_TA = "(?:ら(?!し)|り)?";
/** 書かれ, 書かせ e 書け conjugam como qualquer verbo ichidan. */
const ICHIDAN = `(?:られ)?(?:る|れば|よう|て${AFTER_TE}|た${AFTER_TA}|${NEGATIVE}|${POLITE})?`;
const after = (source: string) => new RegExp(`^(?:${source})`);
const ADJECTIVE = after("い|く(?:て|な(?:い|かった))?|か(?:った(?:ら|り)?|ろう)|ければ|さ(?!れ|せ)|そう|すぎ(?:る|た|て|ます|ました)?");

/**
 * Bases de um verbo: a forma de onde sai, quantas letras do fim cortar e o que pode vir depois. A base aberta
 * também vale sem terminação.
 */
const BASES: { form: Form; cut: number; tail?: RegExp; open?: boolean; extra?: number; only?: RegExp }[] = [
  { form: "te", cut: 0, tail: after(AFTER_TE) },
  { form: "te", cut: 1, tail: after("[ちじ]ゃ(?:う|った|って|いま(?:す|した))?") },
  { form: "ta", cut: 0, tail: after(AFTER_TA) },
  { form: "nai", cut: 2, tail: after(NEGATIVE) },
  { form: "masu", cut: 2, tail: after(`(?:${POLITE})?`), open: true },
  { form: "ba", cut: 0 },
  { form: "volitional", cut: 0 },
  { form: "potential", cut: 1, tail: after(ICHIDAN), open: true, extra: RARE },
  { form: "passive", cut: 1, tail: after(ICHIDAN), open: true, extra: RARE },
  { form: "causative", cut: 1, tail: after(ICHIDAN), open: true, extra: RARE },
  // 待たされる é 待たせられる encurtado. Já 動かされる vem de 動かす, que custa menos.
  { form: "nai", cut: 2, tail: after(`され${ICHIDAN}`), extra: 2 * RARE, only: /v5(?!s)/ },
];

function formsOf(word: Word, spelling: string) {
  if (!isVerb(word)) return undefined;
  // `conjugations` só tem as classes treinadas no app. As outras seguem uma delas.
  const p = word.p.replace("vs-s", "vs-i").replace(/v5(?:r-i|aru)/, "v5r").replace("v5u-s", "v5u");
  const forms = conjugations({ ...word, k: spelling, p }, "kanji");
  // 下さる e なさる fazem 下さいます e なさいます.
  if (forms?.masu && word.p.includes("v5aru")) forms.masu = forms.masu.replace(/ります$/, "います");
  return forms;
}

/** Peças gramaticais sem verbete próprio: sem elas, でした viraria で + した, e しに行く teria 死ぬ. */
const GLUE = "だ でした でしょ だったら でしたら ございます ございました ございません ん んです んだ んで んじゃ んだろう んでしょう ならない ならなかった なりません いけない いけなかった いけません ものでした もん とこ しに";

const codesOf = (word: Word) => word.p.split(",");
const isExpression = (word: Word) => codesOf(word).includes("exp");
const isAffix = (word: Word) => codesOf(word).every((code) => /^(n-suf|suf|ctr|n-pref|pref)$/.test(code));

/** ゴミ e ニコニコ também se escrevem em hiragana. バス, não. */
const isNative = (word: Word) => hasKanji(word.k) || codesOf(word).includes("adv");

export function buildLexicon(dictionary: Dictionary): Lexicon {
  const entries = new Map<string, Entry[]>();
  let longest = 1;
  const keep = (part: string, entry: Entry) => {
    const list = entries.get(part);
    if (list) list.push(entry);
    else entries.set(part, [entry]);
    longest = Math.max(longest, part.length);
  };

  for (const part of GLUE.split(" ")) keep(part, { word: { i: 0, k: "", r: part, g: "", p: "aux", l: 0 }, reading: part, price: 0 });
  const inKanji = new Set([...dictionary.values()].map((word) => word.k));

  for (const word of dictionary.values()) {
    // 話をする não é de nível nenhum: separado, 話 ainda serve de lacuna. Já ことがある e ようになる são gramática.
    const rareVerb = !word.l && Boolean(word.k) && isVerb(word);
    if (rareVerb && !word.u && isExpression(word)) continue;
    const spoken = formsOf(word, word.r);
    const kana = isNative(word) ? [word.r, toHiragana(word.r)] : [word.r];
    for (const spelling of new Set([...kana, word.k, ...(word.x ?? [])].filter(Boolean))) {
      const price = priceOf(word, spelling);
      const kanji = hasKanji(spelling);
      // はもう é は + もう, e não o raro 食む.
      if (rareVerb && !kanji && !isExpression(word)) continue;
      // 街 sozinho é まち: がい é só o sufixo. E ３日 pode ser みっか ou さんにち.
      if ((kanji && spelling.length === 1 && isAffix(word)) || /[0-9０-９]/.test(spelling)) continue;
      // 一月 é いちがつ: um mês se escreve ひと月 ou 一か月.
      if (spelling === "一月" && word.r === "ひとつき") continue;
      // 何 é なん em 何です e 何の, e なに em 何が e 何を.
      if (spelling === "何") {
        keep(spelling, { word, reading: word.r, price, tail: word.r === "なん" ? /^(?=[だでとのなて])/ : /^(?![だでとのなて])/ });
        continue;
      }
      // 彼の é 彼 + の, e não あの em kanji, e 何時か é 何時 + か. 今日は só é こんにちは quando está sozinho.
      if (kanji && word.u && /[のはか]$/.test(spelling) && inKanji.has(spelling.slice(0, -1))) {
        if (spelling.endsWith("は")) keep(spelling, { word, reading: word.r, price, tail: /^(?=[。！？!?]|$)/ });
        continue;
      }
      keep(spelling, { word, reading: word.r, price });
      if (isIAdjective(word) && !word.p.includes("adj-ix")) {
        keep(spelling.slice(0, -1), { word, reading: word.r.slice(0, -1), price, tail: ADJECTIVE });
      }
      const forms = formsOf(word, spelling);
      for (const { form, cut, tail, open, extra = 0, only } of BASES) {
        if (only && !only.test(word.p)) continue;
        const [part, reading] = [forms?.[form], spoken?.[form]].map((text) => text?.slice(0, text.length - cut));
        if (part && reading) keep(part, { word, reading, price: price + extra, tail, open });
      }
    }
  }
  return { entries, longest };
}

// ---------------------------------------------------------------- divisão

/** `bare`: a base de um verbo sem terminação, como 食べ em 食べ過ぎる. */
type Found = { word: Word; reading: string; price: number; bare: boolean };
/** Trecho que começa a divisão mais barata dali até o fim. Sem `found`, é uma letra que o dicionário não explica. */
type Step = { size: number; cost: number; found?: [Found, ...Found[]] };

/** Uma letra sem palavra custa mais que duas palavras inteiras. */
const UNKNOWN = 3;
/** だが, でも e ところで quase sempre abrem a oração: no meio dela, são だ + が, で + も e ところ + で. */
const INSIDE = 1.5;

function scriptOf(ch = "") {
  if (hasKanji(ch)) return "kanji";
  if (/[ァ-ヺー]/.test(ch)) return "katakana";
  if (/[ぁ-ゖ]/.test(ch)) return "hiragana";
  return /[0-9０-９A-Za-zＡ-Ｚａ-ｚ]/.test(ch) ? "latim" : "";
}

/** 行った serve a 行く e a 行う: depois de を é 行う, e fora disso quase sempre 行く. */
const isOdd = (word: Word, before: string | undefined) => /^行[くう]$/.test(word.k) && (before === "を") !== (word.k === "行う");

/** Palavras que podem começar em `at`, agrupadas pelo tamanho do trecho e da mais barata para a mais cara. */
function wordsAt(text: string, at: number, { entries, longest }: Lexicon) {
  const spans = new Map<number, [Found, ...Found[]]>();
  const inside = scriptOf(text[at - 1]) !== "";
  for (let size = Math.min(longest, text.length - at); size > 0; size--) {
    for (const { word, reading, price, tail, open } of entries.get(text.slice(at, at + size)) ?? []) {
      const ending = tail ? text.slice(at + size).match(tail)?.[0] : "";
      if (ending === undefined) continue;
      // Um kana solto acerta pedaços de outras palavras por acaso.
      if (size + ending.length === 1 && word.i && !isParticle(word) && !hasKanji(text[at]!)) continue;
      // みず é 水 e いぬ é 犬, e não 見ず e 居ぬ: essas formas são da escrita, que usa kanji.
      if (size === 1 && /^[ずぬ]/.test(ending) && !hasKanji(text[at]!)) continue;
      const bare = Boolean(open) && !ending;
      const late = inside && codesOf(word).every((code) => code === "conj" || code === "int");
      const extra = (bare || isOdd(word, text[at - 1]) ? RARE : 0) + (late ? INSIDE : 0);
      const found: Found = { word, reading: reading + ending, bare, price: price + extra };
      const list = spans.get(size + ending.length);
      if (list) list.push(found);
      else spans.set(size + ending.length, [found]);
    }
  }
  for (const list of spans.values()) list.sort((a, b) => a.price - b.price);
  return spans;
}

function cheapest(text: string, lexicon: Lexicon): Step[] {
  const steps: Step[] = [];
  steps[text.length] = { size: 0, cost: 0 };
  for (let at = text.length - 1; at >= 0; at--) {
    let step: Step = { size: 1, cost: UNKNOWN + steps[at + 1]!.cost };
    for (const [size, found] of wordsAt(text, at, lexicon)) {
      const cost = 1 + found[0].price + steps[at + size]!.cost;
      if (cost < step.cost) step = { size, cost, found };
    }
    steps[at] = step;
  }
  return steps;
}

const isGrammar = (word: Word) => codesOf(word).some((code) => /^(prt|cop|aux|aux-v|aux-adj|suf|exp)$/.test(code));

/** Outra palavra tem a mesma escrita e é quase tão provável? */
function hasRival(part: string, [top, ...others]: [Found, ...Found[]]) {
  const kanji = hasKanji(part);
  // Concorre quem está a cerca de um nível. Palavra de kanji em kana encarece 0,3 por nível: a margem acompanha.
  const margin = kanji ? 0.035 : !top.word.k || top.word.u ? 0.015 : 0.35;
  return others.some(
    ({ word, reading, price }) =>
      price - top.price <= margin &&
      (kanji ? reading !== top.reading : word.k[0] !== top.word.k[0]) &&
      // 私 é わたし ou わたくし, com o mesmo significado: fica a primeira.
      meaningsOf(word)[0] !== meaningsOf(top.word)[0],
  );
}

/** O trecho pode ser só um pedaço de uma palavra que o dicionário não tem? */
function isPiece(part: string, { word, bare }: Found, left: string, right: string, prev: Step | undefined, next: Step) {
  const one = part.length === 1 && hasKanji(part);
  const glued = left !== "" && left !== "hiragana";
  if (prev && !prev.found && left === scriptOf(part[0])) return true;
  if (right && !next.found && right === scriptOf(part.at(-1))) return true;
  // Um kanji muda de leitura quando encosta em outro ou em número: 本 em 三本.
  if (one && (glued || right === "kanji")) return true;
  // 愛 em 愛せる: depois de um kanji sozinho, o hiragana tem de ser partícula ou auxiliar.
  if (one && right === "hiragana" && !(next.found && isGrammar(next.found[0].word))) return true;
  // Segunda parte de um composto: 好き se lê ずき em 旅行好き. Um advérbio não forma composto: 昨日買った.
  const free = !bare && !codesOf(word).every((code) => /^n/.test(code)) && prev?.found && codesOf(prev.found[0].word).includes("adv");
  if (glued && !free && hasKanji(part[0]!) && scriptOf(part.at(-1)) === "hiragana") return true;
  // やすい não é 安い em 作りやすい. Já em 独り占めする, する é する mesmo.
  const base = prev?.found;
  const afterBase = base?.some((item) => item.bare && item.word.k[0] === base[0].word.k[0]) ?? false;
  return afterBase && !isGrammar(word) && word.k !== "為る";
}

export function segment(text: string, lexicon: Lexicon): Token[] {
  const steps = cheapest(text, lexicon);
  const tokens: Token[] = [];
  let prev: Step | undefined;
  for (let at = 0; at < text.length; at += prev.size) {
    const step = steps[at]!;
    const end = at + step.size;
    const part = text.slice(at, end);
    const [top] = step.found ?? [];
    const last = tokens.at(-1);
    if (top?.word.i && !hasRival(part, step.found!) && !isPiece(part, top, scriptOf(text[at - 1]), scriptOf(text[end]), prev, steps[end]!)) {
      tokens.push([part, isKana(part) ? "" : top.reading, top.word.i]);
    } else if (last?.length === 1) last[0] += part;
    else tokens.push([part]);
    prev = step;
  }
  return tokens;
}

/** Trechos que servem de lacuna: palavras de nível JLPT que não são partículas. */
export const targetsOf = (tokens: readonly Token[], dictionary: Dictionary) =>
  tokens.flatMap((token, index) => {
    const word = token[2] ? dictionary.get(token[2]) : undefined;
    return word && word.l > 0 && !isParticle(word) && token[1] !== null && token[0].length > 1 - Number(hasKanji(token[0])) ? [index] : [];
  });

export type ParsedLine = { jp: string; tr: string };

/** Uma frase por linha, com tradução opcional depois de tab ou "|". Texto corrido é cortado em 。！？. */
export function parseText(raw: string): ParsedLine[] {
  return raw.split(/\r?\n/).flatMap((line) => {
    const [jp = "", ...rest] = line.split(/\t|\|/);
    const tr = rest.join(" ").trim();
    if (tr) return jp.trim() ? [{ jp: jp.trim(), tr }] : [];
    return (jp.match(/[^。！？!?]+[。！？!?]*[」』]?/g) ?? []).map((part) => ({ jp: part.trim(), tr: "" })).filter((part) => part.jp);
  });
}

export function importText(raw: string, lexicon: Lexicon, dictionary: Dictionary): { sentences: CustomSentence[]; skipped: string[] } {
  const sentences: CustomSentence[] = [];
  const skipped: string[] = [];
  for (const { jp, tr } of parseText(raw)) {
    const t = segment(jp, lexicon);
    const targets = targetsOf(t, dictionary);
    if (targets.length) sentences.push({ jp, tr, t, targets });
    else skipped.push(jp);
  }
  return { sentences, skipped };
}
