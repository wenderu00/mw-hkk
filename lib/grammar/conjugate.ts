import type { Word } from "@/lib/data/types";

/** Formas treinadas no modo de conjugação, com o nome mostrado na tela. */
export const FORMS = {
  masu: "educado",
  mashita: "passado educado",
  masen: "negativo educado",
  te: "forma て",
  ta: "passado",
  nai: "negativo",
  nakatta: "passado negativo",
  tai: "querer fazer (たい)",
  ba: "condicional (ば)",
  volitional: "volitivo (vamos…)",
  potential: "potencial (conseguir)",
  passive: "passiva",
  causative: "causativa",
} as const;

export type Form = keyof typeof FORMS;

const GODAN: Record<string, { a: string; i: string; e: string; o: string; te: string; ta: string }> = {
  う: { a: "わ", i: "い", e: "え", o: "お", te: "って", ta: "った" },
  く: { a: "か", i: "き", e: "け", o: "こ", te: "いて", ta: "いた" },
  ぐ: { a: "が", i: "ぎ", e: "げ", o: "ご", te: "いで", ta: "いだ" },
  す: { a: "さ", i: "し", e: "せ", o: "そ", te: "して", ta: "した" },
  つ: { a: "た", i: "ち", e: "て", o: "と", te: "って", ta: "った" },
  ぬ: { a: "な", i: "に", e: "ね", o: "の", te: "んで", ta: "んだ" },
  ぶ: { a: "ば", i: "び", e: "べ", o: "ぼ", te: "んで", ta: "んだ" },
  む: { a: "ま", i: "み", e: "め", o: "も", te: "んで", ta: "んだ" },
  る: { a: "ら", i: "り", e: "れ", o: "ろ", te: "って", ta: "った" },
};

type Endings = Record<Form, string>;

const ichidan: Endings = {
  masu: "ます", mashita: "ました", masen: "ません", te: "て", ta: "た", nai: "ない", nakatta: "なかった",
  tai: "たい", ba: "れば", volitional: "よう", potential: "られる", passive: "られる", causative: "させる",
};

function godan(last: string): Endings | undefined {
  const row = GODAN[last];
  if (!row) return undefined;
  return {
    masu: `${row.i}ます`, mashita: `${row.i}ました`, masen: `${row.i}ません`, te: row.te, ta: row.ta,
    nai: `${row.a}ない`, nakatta: `${row.a}なかった`, tai: `${row.i}たい`, ba: `${row.e}ば`, volitional: `${row.o}う`,
    potential: `${row.e}る`, passive: `${row.a}れる`, causative: `${row.a}せる`,
  };
}

const suru: Endings = {
  masu: "します", mashita: "しました", masen: "しません", te: "して", ta: "した", nai: "しない", nakatta: "しなかった",
  tai: "したい", ba: "すれば", volitional: "しよう", potential: "できる", passive: "される", causative: "させる",
};

const kuru: Endings = {
  masu: "きます", mashita: "きました", masen: "きません", te: "きて", ta: "きた", nai: "こない", nakatta: "こなかった",
  tai: "きたい", ba: "くれば", volitional: "こよう", potential: "こられる", passive: "こられる", causative: "こさせる",
};

/** Todas as formas de um verbo, na escrita dada (kanji ou kana), ou undefined quando não é verbo. */
export function conjugations(word: Word, script: "kanji" | "kana"): Partial<Record<Form, string>> | undefined {
  const base = script === "kanji" ? word.k || word.r : word.r;
  const codes = word.p.split(",");
  const apply = (stem: string, endings: Endings) =>
    Object.fromEntries(Object.entries(endings).map(([form, ending]) => [form, stem + ending])) as Record<Form, string>;

  if (codes.some((code) => code === "vk") && word.r.endsWith("くる")) {
    if (script === "kana" || !base.endsWith("来る")) return apply(base.slice(0, -2), kuru);
    const stem = `${base.slice(0, -2)}来`;
    return Object.fromEntries(Object.entries(kuru).map(([form, ending]) => [form, stem + ending.slice(1)])) as Record<Form, string>;
  }
  if (codes.some((code) => code === "vs-i") && word.r.endsWith("する")) {
    // 為る quase não aparece: o verbo solto fica sempre em kana.
    const text = base.endsWith("する") ? base : word.r;
    return apply(text.slice(0, -2), suru);
  }
  if (codes.some((code) => /^v1/.test(code)) && base.endsWith("る")) return apply(base.slice(0, -1), ichidan);
  if (codes.some((code) => /^v5(?!aru|r-i|u-s)/.test(code))) {
    const endings = godan(base.slice(-1));
    if (!endings) return undefined;
    const forms = apply(base.slice(0, -1), endings);
    if (codes.includes("v5k-s")) {
      // 行く: いって e いった, em vez de いいて e いいた.
      forms.te = `${base.slice(0, -1)}って`;
      forms.ta = `${base.slice(0, -1)}った`;
    }
    return forms;
  }
  return undefined;
}

/** Qual forma é `surface`, quando ela é exatamente uma das treinadas. */
export function formOf(word: Word, surface: string): { form: Form; script: "kanji" | "kana" } | undefined {
  for (const script of ["kanji", "kana"] as const) {
    const all = conjugations(word, script);
    if (!all) return undefined;
    for (const [form, text] of Object.entries(all)) if (text === surface) return { form: form as Form, script };
  }
  return undefined;
}
