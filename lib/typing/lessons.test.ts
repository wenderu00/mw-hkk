import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { LevelCorpus } from "@/lib/data/corpus";
import type { LevelData, Word } from "@/lib/data/types";
import { displayForm } from "@/lib/data/words";
import { hasKanji } from "@/lib/kana";
import { seeded } from "@/lib/random";
import { KANA_LESSONS, kanaLessonPrompts, kanaOf, sentencePrompts, usesOnly, weakPrompts, wordPrompts } from "@/lib/typing/lessons";
import { guideFor, createTyping, isTypable, press, syllablesOf } from "@/lib/typing/romaji";

const read = <T,>(name: string) => JSON.parse(readFileSync(`public/data/${name}.json`, "utf8")) as T;
const dictionary = new Map(read<{ words: Word[] }>("words").words.map((word) => [word.i, word]));

function corpusOf(level: LevelData["level"]): LevelCorpus {
  const data = read<LevelData>(`n${level}`);
  return { level, items: data.items, sentences: new Map(data.sentences.map((sentence) => [sentence.id, sentence])) };
}

function typesClean(kana: string) {
  let state = createTyping(kana);
  for (const key of guideFor(state).map((unit) => unit.keys).join("")) {
    const out = press(state, key);
    if (out.result !== "hit") return false;
    state = out.state;
  }
  return state.done;
}

describe("lições de digitação", () => {
  it("toda lição de kana gera textos que dá para digitar", () => {
    for (const lesson of KANA_LESSONS) {
      const prompts = kanaLessonPrompts(lesson, dictionary, seeded(7));
      expect(prompts.length, lesson.id).toBeGreaterThan(3);
      for (const prompt of prompts) expect([lesson.id, prompt.kana, typesClean(prompt.kana)]).toEqual([lesson.id, prompt.kana, true]);
      expect(new Set(prompts.map((prompt) => prompt.key)).size, lesson.id).toBe(prompts.length);
    }
  });

  it("as palavras de uma lição só usam sílabas já vistas", () => {
    const known = new Set([..."あいうえおかきくけこ"]);
    expect(usesOnly("えき", known)).toBe(true);
    expect(usesOnly("さけ", known)).toBe(false);
    expect(usesOnly("きゃく", known)).toBe(false);
  });

  const wordOf = (form: string) => [...dictionary.values()].find((word) => word.k === form && word.l > 0)!;

  it("a etapa de kanji mistura a resposta com homófonos e escritas parecidas", () => {
    const candidates = (form: string) => wordPrompts([wordOf(form)], 1, dictionary, seeded(1))[0]!.candidates!;
    // 公園 tem homófonos de sobra. 図書館 não tem nenhum: entram outras palavras com os mesmos kanji.
    expect(candidates("公園")).toEqual(expect.arrayContaining(["公園", ...wordOf("公園").h!.slice(0, 3)]));
    const library = candidates("図書館");
    expect(library).toContain("図書館");
    expect(library.filter((form) => /[図書館]/.test(form))).toHaveLength(4);
    // O final em kana não pode entregar a resposta.
    expect(candidates("泳ぐ").every((form) => form.endsWith("ぐ"))).toBe(true);
  });

  it("toda palavra com kanji tem quatro candidatos diferentes, e em kana não há etapa", () => {
    const words = [...dictionary.values()].filter((word) => word.l === 5);
    const prompts = wordPrompts(words, words.length, dictionary, seeded(4));
    for (const { word, tokens, candidates } of prompts) {
      const form = tokens![0]![0];
      if (hasKanji(form)) expect([form, new Set(candidates).size, candidates!.includes(form)]).toEqual([form, 4, true]);
      else expect([word!.r, candidates]).toEqual([word!.r, undefined]);
    }
    expect(wordPrompts(words, 5, undefined, seeded(4)).every((prompt) => prompt.candidates === undefined)).toBe(true);
  });

  it("o preenchimento da etapa de kanji não traz palavra que se lê como a resposta", () => {
    const readings = new Map<string, Set<string>>();
    for (const word of dictionary.values()) if (word.l > 0) readings.set(displayForm(word), (readings.get(displayForm(word)) ?? new Set()).add(word.r));
    const words = [...dictionary.values()].filter((word) => word.l >= 4 && hasKanji(displayForm(word)));
    const wrong = wordPrompts(words, words.length, dictionary, seeded(5)).flatMap(({ word, candidates }) =>
      candidates!.filter((form) => form !== displayForm(word!) && !word!.h?.includes(form) && readings.get(form)!.has(word!.r)).map((form) => `${word!.r}: ${form}`),
    );
    expect(wrong).toEqual([]);
    // Uma escrita comum da própria palavra também estaria certa.
    const early = { ...wordOf("早い"), h: undefined };
    const alike = wordPrompts([early], 1, dictionary, seeded(1))[0]!.candidates!.filter((form) => form !== "早い");
    expect(wordPrompts([{ ...early, x: alike }], 1, dictionary, seeded(1))[0]!.candidates!.some((form) => alike.includes(form))).toBe(false);
  });

  it("treina as sílabas mais erradas, cada uma na escrita dela", () => {
    const stat = (kana: string, hits: number, misses: number) => ({ kana, hits, misses, ms: 0 });
    const uses = (kana: string, wanted: string) => syllablesOf(kana).some(({ text }) => text === wanted);
    const nu = weakPrompts([stat("ぬ", 2, 6), stat("あ", 50, 0)], dictionary, seeded(2));
    expect(nu.length).toBeGreaterThan(2);
    expect(nu.every((prompt) => uses(prompt.kana, "ぬ"))).toBe(true);

    const mixed = weakPrompts([stat("シ", 2, 6), stat("し", 2, 6)], dictionary, seeded(2));
    const words = mixed.filter((prompt) => prompt.word);
    expect(mixed[0]!.kana).toMatch(/シ/);
    expect(words.filter((prompt) => uses(prompt.kana, "シ"))).toHaveLength(4);
    expect(words.filter((prompt) => uses(prompt.kana, "し"))).toHaveLength(4);

    // Um ッ solto não se digita, e a pontuação das rodadas antigas não é sílaba.
    expect(weakPrompts([stat("ッ", 2, 6), stat("。", 0, 9)], dictionary, seeded(2)).every((prompt) => prompt.word && uses(prompt.kana, "ッ"))).toBe(true);
    expect(weakPrompts([stat("。", 0, 9)], dictionary)).toEqual([]);
    expect(weakPrompts([], dictionary)).toEqual([]);
  });

  it("toda frase marcada como digitável funciona do começo ao fim", () => {
    for (const level of [5, 4, 3, 2, 1] as const) {
      const corpus = corpusOf(level);
      const failures = [...corpus.sentences.values()].filter((s) => s.ty && !(isTypable(kanaOf(s.t)) && typesClean(kanaOf(s.t)))).map((s) => s.jp);
      expect([level, failures.length, failures.slice(0, 5)]).toEqual([level, 0, []]);
      expect(sentencePrompts([corpus], new Set(), { count: 8, maxLength: 20 }, seeded(3))).toHaveLength(8);
    }
  });
});
