import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildLexicon, importText, parseText, segment, targetsOf } from "@/lib/custom/segment";
import type { LevelData, Token, Word } from "@/lib/data/types";
import { toHiragana } from "@/lib/kana";

const { words } = JSON.parse(readFileSync("public/data/words.json", "utf8")) as { words: Word[] };
const dictionary = new Map(words.map((word) => [word.i, word]));
const lexicon = buildLexicon(dictionary);
const show = (text: string) => segment(text, lexicon).map((token) => (token[1] ? `${token[0]}(${token[1]})` : token[0]));
const blanks = (text: string) => {
  const tokens = segment(text, lexicon);
  return targetsOf(tokens, dictionary).map((index) => tokens[index]![0]);
};

describe("importar textos", () => {
  it("separa nomes, partículas e verbos conjugados", () => {
    expect(show("毎日新聞を読みます。")).toEqual(["毎日(まいにち)", "新聞(しんぶん)", "を", "読みます(よみます)", "。"]);
    expect(show("公園で友達に会った")).toEqual(["公園(こうえん)", "で", "友達(ともだち)", "に", "会った(あった)"]);
    expect(show("この本は面白かった")).toEqual(["この", "本(ほん)", "は", "面白かった(おもしろかった)"]);
  });

  it.each([
    ["家を出ました。", "出ました", "でました", "出る"],
    ["赤い服を着た。", "着た", "きた", "着る"],
    ["会議を行います。", "行います", "おこないます", "行う"],
    ["友達と話をした。", "話", "はなし", "話"],
    ["今日は寒いですね。", "今日", "きょう", "今日"],
    ["彼の家は駅に近い。", "彼", "かれ", "彼"],
    ["木の下に猫がいる。", "下", "した", "下"],
    ["東京へ行った。", "行った", "いった", "行く"],
    ["試合を行った。", "行った", "おこなった", "行う"],
  ])("em %s %s se lê %s", (text, part, reading, written) => {
    const tokens = segment(text, lexicon);
    const index = tokens.findIndex((token) => token[0] === part);
    expect(tokens[index]?.[1]).toBe(reading);
    expect(dictionary.get(tokens[index]![2]!)?.k).toBe(written);
    expect(targetsOf(tokens, dictionary)).toContain(index);
  });

  it("lê 今日は como こんにちは só quando está sozinho", () => {
    expect(show("今日は")).toEqual(["今日は(こんにちは)"]);
    expect(show("今日は！")).toEqual(["今日は(こんにちは)", "！"]);
    expect(show("今日は、いい天気ですね。").slice(0, 3)).toEqual(["今日(きょう)", "は", "、"]);
  });

  it("não faz lacuna quando a palavra pode ser outra", () => {
    // あいた ou ひらいた.
    expect(blanks("窓が開いた。")).toEqual(["窓"]);
    // 来た ou 着た.
    expect(blanks("友達がきた。")).toEqual(["友達"]);
    // Em 旅行好き, 好き se lê ずき; em 三本, 本 se lê ぼん.
    expect(blanks("旅行好きの友達")).toEqual(["旅行", "友達"]);
    expect(blanks("鉛筆を三本ください。")).toEqual(["鉛筆", "ください"]);
  });

  it("lê os meses como meses", () => {
    // 一月 também é ひとつき nas listas do JLPT.
    expect(show("一月は寒い。")[0]).toBe("一月(いちがつ)");
    expect(show("学校は四月に始まる。")).toContain("四月(しがつ)");
  });

  it("não confunde gramática com palavra", () => {
    expect(blanks("学生でした。")).toEqual(["学生"]);
    expect(blanks("春だが寒い。")).toEqual(["春", "寒い"]);
    expect(blanks("行かなければならない。")).toEqual(["行かなければ"]);
    expect(blanks("私はもう食べた。")).toEqual(["私", "もう", "食べた"]);
    expect(blanks("買い物をしに行きます。")).toEqual(["買い物", "行きます"]);
    expect(blanks("これは私のものでした。")).toEqual(["これ", "私"]);
    expect(blanks("だって忙しいもん。")).toEqual(["だって", "忙しい"]);
  });

  it("faz lacuna do verbo logo depois de um advérbio", () => {
    expect(blanks("昨日買った本を読む。")).toEqual(["昨日", "買った", "本", "読む"]);
    // Depois de outra palavra pode ser um composto: 外出して se lê がいしゅつして.
    expect(blanks("外国語って難しい。")).not.toContain("語って");
  });

  it("reconhece as formas da fala", () => {
    expect(show("もう帰らなくっちゃ。")).toContain("帰らなくっちゃ(かえらなくっちゃ)");
    expect(show("近くには住んでません。")).toContain("住んでません(すんでません)");
    expect(show("宿題を忘れちゃった。")).toContain("忘れちゃった(わすれちゃった)");
    expect(show("少々お待ちください。")).toContain("待ち(まち)");
    expect(show("駅で待たされた。")).toContain("待たされた(またされた)");
  });

  it("lê texto só em kana", () => {
    const written = (text: string) => segment(text, lexicon).flatMap((token) => (token[2] ? [dictionary.get(token[2])!.k] : []));
    expect(written("みずをください。")).toContain("水");
    expect(written("いぬがいます。")).toContain("犬");
    expect(written("ごみをすててください。")).toContain("塵");
    expect(written("めがねはどこですか。")).toContain("眼鏡");
    expect(written("まいあさコーヒーをのみます。")).toEqual(expect.arrayContaining(["毎朝", "飲む"]));
  });

  it("reconhece as outras escritas da palavra", () => {
    const meal = words.find((word) => word.r === "ごはん")!;
    const understand = words.find((word) => word.r === "わかる")!;
    const extended = new Map(dictionary)
      .set(meal.i, { ...meal, k: "御飯", x: ["ご飯"] })
      .set(understand.i, { ...understand, k: "分かる", x: ["解る"] });
    const tokens = segment("ご飯の味が解りません。", buildLexicon(extended));
    expect(tokens).toContainEqual(["ご飯", "ごはん", meal.i]);
    expect(tokens).toContainEqual(["解りません", "わかりません", understand.i]);
  });

  it("lê as frases do app como elas foram revisadas", () => {
    const { sentences } = JSON.parse(readFileSync("public/data/n5.json", "utf8")) as LevelData;
    const placed = (tokens: readonly Token[]) => {
      let at = 0;
      return tokens.map((token) => [`${(at += token[0].length)} ${token[0]}`, token] as const);
    };
    const wrong: string[] = [];
    let compared = 0;
    for (const { jp, t } of sentences) {
      const known = new Map(placed(t));
      const tokens = segment(jp, lexicon);
      const mine = placed(tokens);
      for (const index of targetsOf(tokens, dictionary)) {
        const [place, [part, reading]] = mine[index]!;
        const [, right, , others = []] = known.get(place) ?? [];
        if (!reading || !right) continue;
        compared++;
        if (![right, ...others].map(toHiragana).includes(toHiragana(reading))) wrong.push(`${part}(${reading}) em ${jp}`);
      }
    }
    expect(compared).toBeGreaterThan(3000);
    expect(wrong.length / compared, wrong.join("\n")).toBeLessThan(0.005);
  });

  it("nunca perde texto", () => {
    for (const text of ["東京タワーへ行ったことがありますか？", "ＡＢＣは１２３だ。", "ムーミン谷の仲間たち"]) {
      expect(segment(text, lexicon).map((token) => token[0]).join("")).toBe(text);
    }
  });

  it("lê uma frase por linha, com tradução depois de tab ou barra", () => {
    expect(parseText("猫です。\tÉ um gato.\n犬です。| É um cão.")).toEqual([
      { jp: "猫です。", tr: "É um gato." },
      { jp: "犬です。", tr: "É um cão." },
    ]);
    expect(parseText("猫です。犬です！元気？").map((line) => line.jp)).toEqual(["猫です。", "犬です！", "元気？"]);
  });

  it("separa o que não tem palavra para treinar", () => {
    const { sentences, skipped } = importText("毎日新聞を読みます。\nＡＢＣ！", lexicon, dictionary);
    expect(sentences).toHaveLength(1);
    expect(sentences[0]!.targets.length).toBeGreaterThan(1);
    expect(skipped).toEqual(["ＡＢＣ！"]);
  });
});
