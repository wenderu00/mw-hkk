import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { LEVELS, type Level, type LevelData, type Word, type WordUses } from "@/lib/data/types";
import { displayForm, meaningsOf } from "@/lib/data/words";
import { hasKanji, isKana, toHiragana } from "@/lib/kana";

const read = <T,>(name: string) => JSON.parse(readFileSync(`public/data/${name}.json`, "utf8")) as T;
const words = read<{ words: Word[] }>("words").words;
const levels = LEVELS.map((level) => read<LevelData>(`n${level}`));
const tokens = levels.flatMap((level) => level.sentences.flatMap((sentence) => sentence.t));

describe("dados gerados por scripts/build-data.mjs", () => {
  it("tudo tem tradução em português, e nada sobra em inglês", () => {
    // \b não conhece acento: "ofício" viraria "of" e "ício".
    const isEnglish = (text: string) => /(?<!\p{L})(the|of|with|from|someone|something|somebody|oneself|one's|to be)(?!\p{L})/iu.test(text);
    expect(words.filter((word) => !word.g || isEnglish(word.g)).map((word) => `${displayForm(word)}: ${word.g}`)).toEqual([]);
    for (const { sentences } of levels) {
      expect(sentences.filter((sentence) => !sentence.pt || isEnglish(sentence.pt) || "en" in sentence).map((sentence) => `${sentence.jp} ${sentence.pt}`)).toEqual([]);
    }
  });

  it("toda palavra citada nas frases tem verbete", () => {
    const known = new Set(words.map((word) => word.i));
    expect(tokens.filter((token) => token[2] && !known.has(token[2]))).toEqual([]);
  });

  it("a cobertura conta cada palavra das frases do nível", () => {
    const { uses } = read<{ uses: WordUses }>("coverage");
    levels.forEach(({ sentences }, index) => {
      const rows = uses[`n${LEVELS[index]!}`];
      const inText = sentences.flatMap((sentence) => sentence.t).filter((token) => token[2]);
      expect(rows.reduce((sum, [, count]) => sum + count, 0)).toBe(inText.length);
      expect(new Set(rows.map(([id]) => id))).toEqual(new Set(inText.map((token) => token[2])));
    });
  });

  it("cada lacuna aponta para a palavra certa e aceita resposta em kana ou kanji", () => {
    for (const { items, sentences } of levels) {
      const byId = new Map(sentences.map((sentence) => [sentence.id, sentence]));
      for (const { w, s } of items) {
        for (const [id, at] of s) {
          const token = byId.get(id)!.t[at]!;
          expect(token[2]).toBe(w);
          expect([...token[0]].every((ch) => hasKanji(ch) || isKana(ch))).toBe(true);
        }
      }
    }
  });

  it("as palavras usam a grafia e a leitura de hoje, não as da lista antiga", () => {
    const listed = new Set(words.filter((word) => word.l > 0).map((word) => `${word.k} ${word.r}`));
    for (const word of ["曲がる まがる", "終わる おわる", "落ちる おちる", "墓地 ぼち", "毎月 まいつき"]) expect(listed).toContain(word);
    for (const word of ["曲る まがる", "終る おわる", "落る おちる", "墓地 はかち"]) expect(listed).not.toContain(word);
  });

  it("a palavra da lista do JLPT é a de uso comum, não outra de mesmo som", () => {
    const meaningOf = (level: Level, form: string) => {
      const word = words.find((word) => word.l === level && displayForm(word) === form);
      return levels.find((data) => data.level === level)!.items.some((item) => item.w === word?.i) ? word!.g : "";
    };
    expect(meaningOf(5, "これ")).toMatch(/^(isto|este)/);
    expect(meaningOf(5, "それ")).toMatch(/^(isso|esse)/);
    expect(meaningOf(5, "コップ")).toMatch(/^copo/);
    expect(meaningOf(5, "だんだん")).toMatch(/^(aos poucos|pouco a pouco|gradualmente)/);
    expect(meaningOf(4, "しかる")).toMatch(/^(repreender|dar bronca)/);
    expect(meaningOf(3, "なお")).toMatch(/^ainda/);
  });

  it("o significado não mostra gíria nem uso antigo", () => {
    const meaningOf = (form: string) => words.find((word) => displayForm(word) === form)!.g;
    expect(meaningOf("息子")).toMatch(/^filho/);
    expect(meaningOf("息子")).not.toMatch(/pênis/);
    expect(meaningOf("野菜")).toMatch(/^(verdura|legume|hortaliça)/);
  });

  it("o contador muda de som conforme o número, e o número encurtado não vira lacuna", () => {
    const read = new Map<string, Set<string>>();
    for (const { sentences } of levels) {
      for (const { t } of sentences) {
        t.forEach(([text, reading], at) => {
          const pair = `${t[at - 1]?.[0].slice(-1).normalize("NFKC")}${text}`;
          read.set(pair, (read.get(pair) ?? new Set()).add(toHiragana(reading ?? "")));
        });
      }
    }
    for (const [pair, reading] of [["1本", "ぽん"], ["2本", "ほん"], ["何本", "ぼん"], ["3匹", "びき"], ["5分", "ふん"], ["四分", "ぷん"]]) expect([pair, [...read.get(pair!)!]]).toEqual([pair, [reading]]);
    for (const { items, sentences } of levels) {
      const byId = new Map(sentences.map((sentence) => [sentence.id, sentence]));
      for (const { s } of items) for (const [id, at] of s) expect(byId.get(id)!.t[at]![1] ?? "").not.toMatch(/っ$/);
    }
  });

  it("a leitura acompanha a okurigana do texto", () => {
    const expected: Record<string, string> = { 答: "こたえ", 祭: "まつり", 行なった: "おこなった", 現われた: "あらわれた", 見積もり: "みつもり", お断り: "おことわり" };
    for (const [text, reading] of tokens) if (reading && expected[text]) expect([text, toHiragana(reading)]).toEqual([text, expected[text]]);
  });

  it("na etapa do kanji, um homófono nunca é outra resposta certa", () => {
    const byForm = Map.groupBy(words, (word) => `${word.k} ${toHiragana(word.r)}`);
    for (const word of words) {
      const meanings = meaningsOf(word);
      for (const form of word.h ?? []) {
        const same = (byForm.get(`${form} ${toHiragana(word.r)}`) ?? []).flatMap(meaningsOf).filter((meaning) => meanings.includes(meaning));
        expect([word.k, form, hasKanji(form), same]).toEqual([word.k, form, true, []]);
      }
    }
    expect(words.find((word) => word.k === "鳥" && word.l === 5)!.h ?? []).not.toContain("鶏");
  });

  it("traz as outras escritas comuns da palavra", () => {
    const spellings = (r: string, k: string) => words.find((word) => word.k === k && word.r === r)?.x;
    expect(spellings("ごはん", "御飯")).toContain("ご飯");
    expect(spellings("いりぐち", "入口")).toContain("入り口");
    expect(spellings("わかる", "分かる")).toContain("解る");
  });
});
