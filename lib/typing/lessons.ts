import type { Dictionary, LevelCorpus } from "@/lib/data/corpus";
import type { Sentence, Token, Word } from "@/lib/data/types";
import { displayForm } from "@/lib/data/words";
import type { KanaStat } from "@/lib/db";
import { hasKanji, isKana, toHiragana, toKatakana } from "@/lib/kana";
import { sample, shuffle, type Rng } from "@/lib/random";
import { isTypable, syllablesOf } from "@/lib/typing/romaji";

/** Um texto para digitar. */
export type TypingPrompt = {
  key: string;
  /** O que as teclas formam. */
  kana: string;
  /** Texto com kanji e leitura, quando é palavra ou frase. */
  tokens?: Token[];
  /** Significado da palavra ou tradução da frase. */
  meaning?: string;
  word?: Word;
  /** ID da frase, para a narração. */
  sentence?: number;
  /** Etapa kana→kanji: candidatos na ordem da lista, com a resposta entre eles. */
  candidates?: string[];
};

// ---------------------------------------------------------------- lições de kana

type Row = { id: string; title: string; kana: string };

const HIRAGANA_ROWS: Row[] = [
  { id: "a", title: "Vogais", kana: "あ い う え お" },
  { id: "k", title: "Linha K", kana: "か き く け こ" },
  { id: "s", title: "Linha S", kana: "さ し す せ そ" },
  { id: "t", title: "Linha T", kana: "た ち つ て と" },
  { id: "n", title: "Linha N", kana: "な に ぬ ね の" },
  { id: "h", title: "Linha H", kana: "は ひ ふ へ ほ" },
  { id: "m", title: "Linha M", kana: "ま み む め も" },
  { id: "y", title: "Linhas Y e W", kana: "や ゆ よ わ を" },
  { id: "r", title: "Linha R e ん", kana: "ら り る れ ろ ん" },
  { id: "g", title: "Sonoras G e Z", kana: "が ぎ ぐ げ ご ざ じ ず ぜ ぞ" },
  { id: "d", title: "Sonoras D, B e P", kana: "だ ぢ づ で ど ば び ぶ べ ぼ ぱ ぴ ぷ ぺ ぽ" },
  { id: "x", title: "っ e combinações 1", kana: "っ きゃ きゅ きょ しゃ しゅ しょ ちゃ ちゅ ちょ にゃ にゅ にょ" },
  { id: "z", title: "Combinações 2", kana: "ひゃ ひゅ ひょ みゃ みゅ みょ りゃ りゅ りょ ぎゃ ぎゅ ぎょ じゃ じゅ じょ びゃ びゅ びょ ぴゃ ぴゅ ぴょ" },
];

const KATAKANA_EXTRA: Row = { id: "e", title: "Sons estrangeiros e ー", kana: "ー ファ フィ フェ フォ ティ ディ ウィ ウェ シェ ジェ チェ" };

export type KanaLesson = { id: string; script: "hiragana" | "katakana"; title: string; kana: string[]; order: number };

const lessonsOf = (script: KanaLesson["script"], rows: Row[]) =>
  rows.map((row, order): KanaLesson => {
    const kana = (script === "katakana" ? toKatakana(row.kana) : row.kana).split(" ");
    return { id: `${script}-${row.id}`, script, title: row.title, kana, order };
  });

export const KANA_LESSONS: KanaLesson[] = [...lessonsOf("hiragana", HIRAGANA_ROWS), ...lessonsOf("katakana", [...HIRAGANA_ROWS, KATAKANA_EXTRA])];

/** Sílabas já vistas até esta lição, na mesma escrita. */
export const knownUntil = (lesson: KanaLesson) =>
  KANA_LESSONS.filter((other) => other.script === lesson.script && other.order <= lesson.order).flatMap((other) => other.kana);

/** O texto usa só as sílabas dadas? O ー acompanha qualquer lição de katakana. */
export function usesOnly(text: string, known: ReadonlySet<string>) {
  const chars = [...text];
  for (let i = 0; i < chars.length; i++) {
    if (known.has(chars[i]! + (chars[i + 1] ?? ""))) i++;
    else if (!known.has(chars[i]!)) return false;
    // Uma sílaba como し sozinha não autoriza しゃ: o ゃ pequeno precisa estar na lição.
    else if (/[ぁぃぅぇぉゃゅょァィゥェォャュョ]/.test(chars[i + 1] ?? "")) return false;
  }
  return true;
}

const drill = (kana: string[], key: string): TypingPrompt => ({ key, kana: kana.join("") });

/** Agrupa sílabas em blocos curtos: 4 a 5 por vez cabem na tela e na memória. */
function blocks(kana: string[], size: number, prefix: string) {
  const out: TypingPrompt[] = [];
  for (let i = 0; i < kana.length; i += size) out.push(drill(kana.slice(i, i + size), `${prefix}-${i}`));
  return out;
}

/** Sílabas na parte misturada da lição: as novas e até 8 das anteriores. */
const MIXED = 25;

export function kanaLessonPrompts(lesson: KanaLesson, dictionary: Dictionary | undefined, rng: Rng = Math.random): TypingPrompt[] {
  const older = knownUntil(lesson).filter((kana) => !lesson.kana.includes(kana));
  // Um っ ou ー solto não se digita sozinho: aparece nas palavras.
  const solo = lesson.kana.filter((kana) => !["っ", "ッ", "ー"].includes(kana));
  const first = blocks(solo, 5, "novas");
  const review = sample(older.filter((kana) => !["っ", "ッ", "ー"].includes(kana)), 8, rng);
  const fresh: string[] = [];
  while (fresh.length < MIXED - review.length) fresh.push(...shuffle(solo, rng));
  const mixed = shuffle([...fresh.slice(0, MIXED - review.length), ...review], rng);
  return [...first, ...blocks(mixed, 5, "mistura"), ...wordsWith(lesson, dictionary, 6, rng)];
}

/** Palavras de verdade escritas só com sílabas já vistas e com alguma da lição. */
function wordsWith(lesson: KanaLesson, dictionary: Dictionary | undefined, count: number, rng: Rng) {
  if (!dictionary) return [];
  const known = new Set([...knownUntil(lesson), ...(lesson.script === "katakana" ? ["ー"] : [])]);
  const fits: Word[] = [];
  for (const word of dictionary.values()) {
    if (word.l < 1 || word.r.length < 2 || word.r.length > 6) continue;
    if (lesson.script === "katakana" ? word.k || toHiragana(word.r) === word.r : toHiragana(word.r) !== word.r) continue;
    if (!lesson.kana.some((kana) => word.r.includes(kana)) || !usesOnly(word.r, known)) continue;
    fits.push(word);
  }
  // As palavras mais básicas primeiro, com algum sorteio.
  return shuffle(fits, rng)
    .sort((a, b) => b.l - a.l)
    .slice(0, count * 3)
    .sort(() => rng() - 0.5)
    .slice(0, count)
    .map(wordPrompt);
}

// ---------------------------------------------------------------- palavras e frases

function wordPrompt(word: Word): TypingPrompt {
  const form = displayForm(word);
  return {
    key: `w-${word.i}`,
    kana: word.r,
    tokens: [[form, hasKanji(form) ? word.r : "", word.i]],
    meaning: word.g,
    word,
  };
}

const CANDIDATES = 4;

type Writing = { text: string; reading: string; level: number; kanji: string[]; ending: string };

/** Separa a escrita em kanji e no kana do fim: 泳 e ぐ em 泳ぐ. */
function writingOf(word: Word): Writing {
  const text = displayForm(word);
  const signs = [...text];
  return { text, reading: word.r, level: word.l, kanji: signs.filter(hasKanji), ending: signs.slice(signs.findLastIndex(hasKanji) + 1).join("") };
}

/** Quanto uma escrita se confunde com a outra. Um final diferente entregaria a resposta, então pesa mais. */
function likeness(a: Writing, b: Writing) {
  const ending = a.ending === b.ending ? 6 : a.text.at(-1) === b.text.at(-1) ? 3 : 0;
  const shared = a.kanji.filter((sign) => b.kanji.includes(sign)).length * 2;
  return ending + shared - Math.abs(a.text.length - b.text.length) - Math.abs(a.level - b.level) * 0.5;
}

/**
 * Candidatos da etapa kana→kanji. Primeiro as palavras de mesma leitura, como num IME. Se faltam, entram
 * escritas parecidas: 図書館 e 映画館, 泳ぐ e 急ぐ. Uma que também se lê como a resposta fica fora, porque
 * poderia estar certa.
 */
function kanjiCandidates(word: Word, pool: readonly Writing[], rng: Rng) {
  const target = writingOf(word);
  const out = [target.text, ...(word.h ?? []).slice(0, CANDIDATES - 1)];
  if (out.length < CANDIDATES) {
    const right = new Set([...(word.x ?? []), ...pool.filter((other) => other.reading === word.r).map((other) => other.text)]);
    const alike = pool.map((other) => ({ text: other.text, score: likeness(target, other) + rng() })).sort((a, b) => b.score - a.score);
    for (const { text } of alike) {
      if (!out.includes(text) && !right.has(text)) out.push(text);
      if (out.length === CANDIDATES) break;
    }
  }
  return shuffle(out, rng);
}

/** Palavras sorteadas da lista. Com `kanjiFrom`, cada uma ganha a etapa de escolher o kanji. */
export function wordPrompts(words: readonly Word[], count: number, kanjiFrom?: Dictionary, rng: Rng = Math.random): TypingPrompt[] {
  const pool = kanjiFrom && [...kanjiFrom.values()].filter((word) => word.l > 0 && hasKanji(displayForm(word))).map(writingOf);
  return sample(words.filter((word) => word.r.length > 1 && isTypable(word.r)), count, rng).map((word) => {
    const prompt = wordPrompt(word);
    return pool && hasKanji(displayForm(word)) ? { ...prompt, candidates: kanjiCandidates(word, pool, rng) } : prompt;
  });
}

/** Leitura da frase inteira em kana. */
export const kanaOf = (tokens: readonly Token[]) => tokens.map((token) => token[1] || token[0]).join("");

/** O texto como se escreve, com kanji. */
export const writtenOf = (prompt: TypingPrompt) => prompt.tokens?.map((token) => token[0]).join("") ?? prompt.kana;

export function sentencePrompt(sentence: Pick<Sentence, "id" | "pt" | "t">): TypingPrompt {
  return {
    key: `f-${sentence.id}`,
    kana: kanaOf(sentence.t),
    tokens: sentence.t,
    meaning: sentence.pt,
    sentence: sentence.id,
  };
}

export type SentenceLimits = { count: number; maxLength: number };

/** Frases do nível, com preferência pelas que têm palavras em estudo. */
export function sentencePrompts(corpora: readonly LevelCorpus[], learning: ReadonlySet<number>, { count, maxLength }: SentenceLimits, rng: Rng = Math.random) {
  const all = corpora
    .flatMap((corpus) => [...corpus.sentences.values()])
    .filter((sentence) => sentence.ty && [...sentence.jp].length <= maxLength);
  const weight = (sentence: Sentence) => sentence.t.filter((token) => token[2] && learning.has(token[2])).length;
  const pool = sample(all, Math.max(count * 8, 60), rng);
  return pool
    .map((sentence) => ({ sentence, score: Math.min(weight(sentence), 3) + rng() * 2 }))
    .sort((a, b) => b.score - a.score)
    .slice(0, count)
    .map(({ sentence }) => sentencePrompt(sentence));
}

// ---------------------------------------------------------------- pontos fracos

/** Taxa de erro com suavização: um único erro em uma tentativa não domina a lista. */
export const weakness = (stat: KanaStat) => (stat.misses + 0.5) / (stat.hits + stat.misses + 4);

export const weakKana = (stats: readonly KanaStat[], limit: number) =>
  stats
    // Rodadas antigas guardaram também a pontuação.
    .filter((stat) => stat.misses > 0 && isKana(stat.kana))
    .sort((a, b) => weakness(b) - weakness(a))
    .slice(0, limit);

/** Sílabas de uma rodada de pontos fracos, e quantas palavras elas dividem. */
const WEAK = { kana: 8, words: 8 };

/** Treino das sílabas mais erradas: blocos só com elas e palavras que as usam, na mesma escrita. */
export function weakPrompts(stats: readonly KanaStat[], dictionary: Dictionary, rng: Rng = Math.random): TypingPrompt[] {
  const weak = weakKana(stats, WEAK.kana).map((stat) => stat.kana);
  if (!weak.length) return [];
  const solo = weak.filter((kana) => !["っ", "ッ", "ー"].includes(kana));
  const repeated = shuffle([...solo, ...solo, ...solo], rng);
  const short = [...dictionary.values()].filter((word) => word.l > 0 && word.r.length >= 2 && word.r.length <= 6);
  // Cada sílaba sorteia as suas: as poucas palavras com シ sumiriam no meio das que têm し.
  const words = weak.flatMap((kana) =>
    shuffle(short.filter((word) => syllablesOf(word.r).some(({ text }) => text === kana)), rng)
      // N5 a N3 na frente. Em katakana elas são poucas, e o resto vem dos outros níveis.
      .sort((a, b) => Math.min(b.l, 3) - Math.min(a.l, 3))
      .slice(0, Math.floor(WEAK.words / weak.length)),
  );
  return [...blocks(repeated, 5, "fracas").slice(0, 5), ...wordPrompts([...new Set(words)], WEAK.words, undefined, rng)];
}
