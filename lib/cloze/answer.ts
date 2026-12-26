import { romajiToKana } from "@/lib/typing/convert";
import { toRomajiGuide } from "@/lib/typing/romaji";
import { hasKanji, normalizeAnswer, toHiragana } from "@/lib/kana";
import type { Token, Word } from "@/lib/data/types";

export type Verdict =
  | "certa"
  /** A palavra é essa, mas em outra forma: 食べる no lugar de 食べました. */
  | "forma"
  | "errada";

/** Começos que mudam com a forma: 来る é く, き ou こ, e いい vira よ em よかった. */
const STARTS: [code: string, starts: string[]][] = [
  ["vk", ["く", "き", "こ"]],
  ["adj-ix", ["い", "よ"]],
];

/** A forma `kana` escrita com os kanji do dicionário: わかりません e 分かる dão 分かりません. */
function inKanji(kana: string, word: Word): string[] {
  const codes = word.p.split(",");
  const starts = STARTS.find(([code]) => codes.includes(code))?.[1];
  return [word.k, ...(word.x ?? [])].filter(hasKanji).flatMap((spelling) => {
    const written = [...spelling];
    const read = [...toHiragana(word.r)];
    while (read.length && written.at(-1) === read.at(-1)) {
      written.pop();
      read.pop();
    }
    const stem = read.join("");
    const stems = starts ? starts.map((start) => stem.slice(0, -1) + start) : [stem];
    return ["", "お", "ご"].flatMap((polite) =>
      stems.flatMap((item) => (item && kana.startsWith(polite + item) ? polite + written.join("") + kana.slice(polite.length + item.length) : [])),
    );
  });
}

const kanjiOf = (text: string) => [...text].filter(hasKanji);

/** Muda só o kana entre os kanji? 入口 e 入り口 sim, 早い e 速い não: ali o kanji muda o sentido. */
function sameKanji(a: string, b: string) {
  const [short, long] = [kanjiOf(a), kanjiOf(b)].sort((one, other) => one.length - other.length) as [string[], string[]];
  return short.every((sign) => long.includes(sign));
}

/** O campo converte romaji enquanto a pessoa digita: FBI chega como FBい, e as duas formas valem. */
const spellingsOf = (text: string) => [normalizeAnswer(text), normalizeAnswer(romajiToKana(text, true))].filter(Boolean);

/** Todas as respostas aceitas para uma lacuna: como está na frase, em kana ou com os kanji do dicionário. */
export function acceptedAnswers(token: Token, word?: Word) {
  const [surface, reading, , others = []] = token;
  const readings = [reading || surface, ...others];
  const written = word ? readings.flatMap((kana) => inKanji(toHiragana(kana), word)) : [];
  const kanji = written.filter((text) => !hasKanji(surface) || sameKanji(text, surface));
  return [...new Set([surface, ...readings, ...kanji].flatMap(spellingsOf))];
}

export function judge(input: string, token: Token, word?: Word): Verdict {
  const answers = spellingsOf(input.trim());
  const within = (accepted: string[]) => answers.some((answer) => accepted.includes(answer));
  if (within(acceptedAnswers(token, word))) return "certa";
  return word && within([word.k, word.r, ...(word.x ?? [])].flatMap(spellingsOf)) ? "forma" : "errada";
}

/** O som aproximado do romaji: sem letras dobradas, vogal longa nem as misturas comuns de grafia. */
const roughly = (kana: string) =>
  toRomajiGuide(kana)
    .replace(/([aiueo])-/g, "$1$1")
    .replace(/iy(?=[auo])/g, "y")
    .replace(/(ch|sh|j)y/g, "$1")
    .replace(/m(?=[bmp])/g, "n")
    .replace(/(.)\1+/g, "$1");

/**
 * O romaji certo da lacuna, quando a resposta errada parece um tropeço de digitação: "chyo" em ちょ, "kinyoubi" em
 * きんようび. Sem isso, a pessoa vê só um kana estranho e não sabe o que errou.
 */
export function typingSlip(input: string, token: Token): string | undefined {
  const reading = readingOf(token);
  const given = romajiToKana(input.trim(), true);
  if (!reading || hasKanji(reading) || !given || hasKanji(given)) return undefined;
  return roughly(given) === roughly(reading) ? toRomajiGuide(reading) : undefined;
}

/** Leitura da lacuna em kana, quando conhecida. */
export function readingOf(token: Token) {
  const [surface, reading] = token;
  if (reading) return reading;
  return reading === "" || token.length === 1 ? surface : undefined;
}
