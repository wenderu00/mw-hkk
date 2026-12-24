import type { Word } from "@/lib/data/types";

/** Como a palavra aparece no app: em kana quando é assim que se costuma escrever. */
export const displayForm = (word: Word) => (word.k && !word.u ? word.k : word.r);

/** Primeiro significado, para espaços curtos. */
export const shortGloss = (word: Word) => word.g.split(";")[0]?.trim() ?? "";

/** Significados sem as notas entre parênteses, para comparar palavras. */
export const meaningsOf = (word: Word) =>
  word.g
    .replace(/\([^)]*\)/g, "")
    .toLowerCase()
    .split(";")
    .map((meaning) => meaning.replace(/\s+/g, " ").trim())
    .filter(Boolean);

const posLabels: [RegExp, string][] = [
  [/^v5/, "verbo godan"],
  [/^v1/, "verbo ichidan"],
  [/^vk/, "verbo irregular (くる)"],
  [/^vs/, "verbo com する"],
  [/^vz/, "verbo ichidan (ずる)"],
  [/^adj-i/, "adjetivo い"],
  [/^adj-na/, "adjetivo な"],
  [/^adj-no/, "nome com の"],
  [/^adj-pn/, "pré-nominal"],
  [/^adj/, "adjetivo"],
  [/^adv/, "advérbio"],
  [/^prt/, "partícula"],
  [/^conj/, "conjunção"],
  [/^int/, "interjeição"],
  [/^pn/, "pronome"],
  [/^ctr/, "contador"],
  [/^num/, "numeral"],
  [/^aux/, "auxiliar"],
  [/^cop/, "cópula"],
  [/^exp/, "expressão"],
  [/^pref|^n-pref/, "prefixo"],
  [/^suf|^n-suf/, "sufixo"],
  [/^n/, "substantivo"],
];

export function posNames(pos: string) {
  const names: string[] = [];
  for (const code of pos.split(",")) {
    const label = posLabels.find(([pattern]) => pattern.test(code))?.[1];
    if (label && !names.includes(label)) names.push(label);
  }
  if (/(^|,)vt(,|$)/.test(pos)) names.push("transitivo");
  if (/(^|,)vi(,|$)/.test(pos)) names.push("intransitivo");
  return names;
}

export const isParticle = (word: Word) => /(^|,)prt(,|$)/.test(word.p);
export const isVerb = (word: Word) => /(^|,)v(1|5|k|s-i|s-s|z)/.test(word.p);
export const isIAdjective = (word: Word) => /(^|,)adj-i(,|$)/.test(word.p) || /(^|,)adj-ix(,|$)/.test(word.p);

/** Grupo usado para sortear alternativas parecidas com a resposta. */
export function posGroup(word: Word) {
  if (isVerb(word)) return "verbo";
  if (/(^|,)adj/.test(word.p)) return "adjetivo";
  if (isParticle(word)) return "particula";
  if (/(^|,)adv/.test(word.p)) return "adverbio";
  if (/(^|,)(n|pn|num|ctr)/.test(word.p)) return "nome";
  return "outro";
}
