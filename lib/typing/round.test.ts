import { describe, expect, it } from "vitest";
import type { TypingPrompt } from "@/lib/typing/lessons";
import { diffText, imeResult, isRanked, roundReducer, startRound, wordAt, wordsToReview, type Round } from "@/lib/typing/round";

const word = { i: 9, k: "公園", r: "こうえん", g: "parque", p: "n", l: 5 } as const;
const park: TypingPrompt = { key: "w", kana: "こうえん", tokens: [["公園", "こうえん", 9]], word, candidates: ["講演", "公園"] };
const plain = (kana: string): TypingPrompt => ({ key: kana, kana });
const TYPED = { recall: false };
const RECALL = { recall: true };

/** Digita as teclas, com "<" no lugar do Backspace. */
function type(round: Round, keys: string, from: number, step = 100) {
  return [...keys].reduce((state, key, index) => {
    const at = from + index * step;
    return roundReducer(state, key === "<" ? { type: "erase", at } : { type: "key", key, at });
  }, round);
}
const only = (kana: string, keys: string, options = TYPED) => type(startRound([plain(kana)], options), keys, 0);

describe("rodada de digitação", () => {
  it("explica como se digita a sílaba errada, até a sílaba seguinte fechar", () => {
    const at = (kana: string, keys: string) => only(kana, keys).correction;
    expect(at("ちょか", "chy")).toMatchObject({ key: "y", text: "ちょ", keys: ["cho", "tyo", "cyo"] });
    expect(at("ちょかさ", "chyo")).toMatchObject({ text: "ちょ" });
    expect(at("ちょかさ", "chyok")).toMatchObject({ text: "ちょ" });
    expect(at("ちょかさ", "chyoka")).toBeUndefined();
    expect(at("きんよう", "kiny")).toMatchObject({ text: "ん", keys: ["nn", "n'", "xn"] });
    expect(at("ちょ", "cho")).toBeUndefined();
    expect(at("にょ", "niy")).toMatchObject({ text: "にょ", keys: ["nyo"], finish: ["xyo", "lyo"] });
    expect(at("にょ", "nixa")).toMatchObject({ text: "ょ", keys: ["xyo", "lyo"] });
    expect(at("こんにゃく", "konny")).toMatchObject({ text: "んにゃ", keys: ["nnnya"] });
    expect(at("こんにちは", "konni")).toMatchObject({ text: "んに", keys: ["nnni"] });
  });

  it("não entrega a leitura escondida na correção", () => {
    expect(type(startRound([park], RECALL), "x", 0).correction).toBeUndefined();
  });

  it("passa pelos textos, conta sílabas e mede o tempo", () => {
    let round = startRound([plain("か"), plain("さ")], { recall: false });
    round = type(round, "ka", 1000);
    expect(round).toMatchObject({ position: 1, kana: 1, hits: 2, ms: 100, phase: "digitando" });
    round = type(round, "xsa", 1300);
    expect(round).toMatchObject({ phase: "fim", kana: 2, hits: 4, misses: 1, ms: 500 });
    expect(round.tally.get("さ")).toEqual({ hits: 1, misses: 1, ms: 400 });
    expect(round.tally.get("か")!.misses).toBe(0);
  });

  it("não conta uma pausa longa inteira", () => {
    let round = startRound([plain("かき")], { recall: false });
    round = type(round, "ka", 0);
    round = type(round, "ki", 60_000);
    expect(round.ms).toBe(100 + 4000 + 100);
  });

  it("depois da leitura pede o kanji, e o kanji errado manda a palavra para a revisão", () => {
    let round = type(startRound([park], { recall: false }), "kouenn", 0);
    expect(round.phase).toBe("kanji");
    round = roundReducer(round, { type: "choose", choice: "講演", at: 900 });
    expect(round).toMatchObject({ phase: "kanji", wrongChoices: ["講演"] });
    round = roundReducer(round, { type: "choose", choice: "公園", at: 1000 });
    expect(round.phase).toBe("fim");
    expect(wordsToReview(round)).toEqual([9]);
  });

  it("erro de tecla só vira revisão quando a leitura está escondida", () => {
    const slip = (prompt: TypingPrompt, recall: boolean) =>
      wordsToReview(type(startRound([prompt], { recall }), "xxkouenn", 0));
    expect(slip(park, false)).toEqual([]);
    expect(slip(park, true)).toEqual([9]);
    // Escrita em kana, a palavra já mostra a leitura.
    const kana: TypingPrompt = { ...park, tokens: [["こうえん", "", 9]], candidates: undefined };
    expect(slip(kana, true)).toEqual([]);
  });

  it("Backspace tira a última letra ou a última sílaba, e nada conta duas vezes", () => {
    // "shi" fecha o し de しゃ. Sem voltar atrás, só xya serviria.
    const stuck = only("しゃしん", "shi");
    expect(stuck).toMatchObject({ typing: { index: 1, buffer: "" }, kana: 0 });
    const back = type(stuck, "<", 300);
    expect(back).toMatchObject({ typing: { index: 0, buffer: "" }, hits: 0, kana: 0, ms: 300 });
    const done = type(back, "shashinn", 400);
    expect(done).toMatchObject({ phase: "fim", kana: 3, hits: 8, misses: 0, ms: 1100 });
    expect([...done.tally]).toEqual([
      ["しゃ", { hits: 1, misses: 0, ms: 600 }],
      ["し", { hits: 1, misses: 0, ms: 300 }],
      ["ん", { hits: 1, misses: 0, ms: 200 }],
    ]);
    expect(only("しゃ", "sy<ha")).toMatchObject({ phase: "fim", hits: 3, misses: 0 });
    // Duas sílabas fechadas por uma tecla só voltam uma de cada vez.
    expect(only("ほん、と", "hon,")).toMatchObject({ typing: { index: 3 }, kana: 2 });
    expect(only("ほん、と", "hon,<")).toMatchObject({ typing: { index: 2 }, kana: 2, hits: 3 });
    expect(only("ほん、と", "hon,<<")).toMatchObject({ typing: { index: 1 }, kana: 1, hits: 2 });
  });

  it("o tempo de cada tecla vai para uma sílaba só", () => {
    // "sshi" fecha o っ e deixa しゃ pela metade.
    const round = only("いらっしゃい", "irasshixyai");
    expect(round).toMatchObject({ phase: "fim", kana: 5, ms: 1000 });
    expect([...round.tally.values()].reduce((sum, stat) => sum + stat.ms, 0)).toBe(1000);
  });

  it("voltar uma sílaba mantém os erros dela", () => {
    const round = only("かき", "xka<kakx");
    expect(round).toMatchObject({ misses: 2, kana: 1 });
    expect(round.tally.get("か")).toMatchObject({ hits: 1, misses: 1 });
  });

  it("Backspace depois de uma tecla errada só tira o aviso, e não volta ao texto anterior", () => {
    const wrong = only("かき", "kax");
    expect(wrong.wrongKey).toBe("x");
    const cleared = type(wrong, "<", 400);
    expect(cleared).toMatchObject({ wrongKey: undefined, kana: 1, typing: { index: 1 } });
    expect(type(cleared, "ki", 500).phase).toBe("fim");
    const second = type(startRound([plain("か"), plain("さ")], TYPED), "ka<", 0);
    expect(second).toMatchObject({ position: 1, kana: 1, hits: 2 });
    const choosing = type(startRound([park], TYPED), "kouenn", 0);
    expect(type(choosing, "<", 700)).toBe(choosing);
  });

  it("a dica mostra a sílaba inteira e passa do ん já digitado", () => {
    const hint = (kana: string, keys: string) => roundReducer(only(kana, keys, RECALL), { type: "reveal" }).revealed;
    expect([hint("しゃしん", ""), hint("いっかい", "i"), hint("さんぽ", "sa"), hint("さんぽ", "san"), hint("しゃしん", "shi")]).toEqual([2, 3, 2, 3, 2]);
    // A palavra que volta para a revisão é a da sílaba mostrada.
    const prompt: TypingPrompt = { key: "f", kana: "ほんを", tokens: [["本", "ほん", 1], ["を", "", 2]] };
    const round = roundReducer(type(startRound([prompt], RECALL), "hon", 0), { type: "reveal" });
    expect(wordsToReview(round)).toEqual([2]);
  });

  it("um erro depois do ん ou do っ é da sílaba e da palavra seguintes", () => {
    const missesOf = (round: Round) => [...round.tally].filter(([, stat]) => stat.misses).map(([kana]) => kana);
    expect(missesOf(only("さんか", "sanxka"))).toEqual(["か"]);
    expect(missesOf(only("きって", "kittxe"))).toEqual(["て"]);
    expect(missesOf(only("さんか", "saknka"))).toEqual(["ん"]);
    // Em "kinen" a sílaba seguinte estava certa: faltou fechar o ん.
    expect(missesOf(only("きんえん", "kinenenn"))).toEqual(["ん"]);
    expect(missesOf(only("しゃ", "shixxya"))).toEqual(["しゃ"]);
    const prompt: TypingPrompt = { key: "f", kana: "ほんかす", tokens: [["本", "ほん", 1], ["貸す", "かす", 3]] };
    expect(wordsToReview(type(startRound([prompt], RECALL), "honxxkasu", 0))).toEqual([3]);
  });

  it("segue com outra leitura aceita, sem contar erro", () => {
    const tomorrow: TypingPrompt = {
      key: "f",
      kana: "あしたは。",
      tokens: [["明日", "あした", 1, ["あす", "みょうにち"]], ["は", "", 2], ["。"]],
    };
    const run = (keys: string) => type(startRound([tomorrow], RECALL), keys, 0);
    for (const keys of ["ashitaha.", "asuha.", "myounichiha."]) expect([keys, run(keys).phase, run(keys).misses]).toEqual([keys, "fim", 0]);
    const other = run("asu");
    expect(other.prompts[0]).toMatchObject({ kana: "あすは。", tokens: [["明日", "あす", 1, ["あした", "みょうにち"]], ["は", "", 2], ["。"]] });
    expect(other).toMatchObject({ kana: 2, hits: 3, typing: { index: 2 } });
    expect([...run("asuha.").tally.keys()]).toEqual(["あ", "す", "は"]);
    // Voltar atrás desfaz a troca, e a leitura de antes continua valendo.
    expect(run("asu<shitaha.")).toMatchObject({ phase: "fim", misses: 0, kana: 4 });
    expect(wordsToReview(run("axxsuha."))).toEqual([1]);
  });

  it("aceita a leitura que continua a anterior e a que acaba antes dela", () => {
    const word = (reading: string, other: string, rest: string): TypingPrompt => ({ key: "f", kana: reading + rest, tokens: [["夜", reading, 1, [other]], [rest]] });
    const run = (prompt: TypingPrompt, keys: string) => type(startRound([prompt], TYPED), keys, 0);
    expect(run(word("よ", "よる", "が"), "yoruga")).toMatchObject({ phase: "fim", misses: 0, kana: 3 });
    expect(run(word("よる", "よ", "が"), "yoga")).toMatchObject({ phase: "fim", misses: 0, kana: 2 });
    // "ji" era metade de じゅ e passa a ser a sílaba じ.
    const minutes: TypingPrompt = { key: "f", kana: "さんじゅっぷん", tokens: [["三十分", "さんじゅっぷん", 1, ["さんじっぷん"]]] };
    const typed = run(minutes, "sanjippunn");
    expect(typed).toMatchObject({ phase: "fim", misses: 0, kana: 6, hits: 10 });
    expect([...typed.tally.keys()]).toEqual(["さ", "ん", "じ", "っ", "ぷ"]);
    expect(run(minutes, "sanjip<<juppunn")).toMatchObject({ phase: "fim", misses: 0, kana: 6, hits: 10 });
    // Com o "n" pendente, a outra leitura pode ser a do trecho seguinte.
    const books: TypingPrompt = { key: "f", kana: "よんほん", tokens: [["四", "よん", 1], ["本", "ほん", 2, ["ぽん"]]] };
    expect(run(books, "yonponn")).toMatchObject({ phase: "fim", misses: 0 });
  });

  it("só kana entra na estatística, e katakana fica em katakana", () => {
    const round = only("シャツ、２０にん。", "shatsu,20ninn.");
    expect(round).toMatchObject({ phase: "fim", kana: 4, hits: 14 });
    expect([...round.tally.keys()]).toEqual(["シャ", "ツ", "に", "ん"]);
  });

  it("ao parar, soma a pausa do fim", () => {
    const stop = (at: number) => roundReducer(only("かき", "ka"), { type: "stop", at });
    expect([stop(1100), stop(60_000)]).toMatchObject([{ phase: "fim", ms: 1100 }, { phase: "fim", ms: 4100 }]);
    // Escolher o kanji não é tempo de digitação.
    const choosing = type(startRound([park], TYPED), "kouenn", 0);
    expect(roundReducer(choosing, { type: "stop", at: 9000 }).ms).toBe(500);
  });

  it("só uma rodada inteira e com sílabas o bastante vale recorde", () => {
    expect([{ kana: 20 }, { kana: 19 }, { kana: 80, partial: true as const }].map(isRanked)).toEqual([true, false, false]);
  });

  it("mostra a tecla errada como está no teclado", () => {
    expect(only("か", "X").wrongKey).toBe("x");
  });

  it("acha a palavra em cada posição da leitura", () => {
    const prompt: TypingPrompt = { key: "f", kana: "わたしは。", tokens: [["私", "わたし", 1], ["は", "", 2], ["。"]] };
    expect([0, 2, 3, 4, 9].map((index) => wordAt(prompt, index))).toEqual([1, 1, 2, undefined, undefined]);
  });

  it("no IME, cada texto conta uma vez e sem a pontuação", () => {
    const prompt: TypingPrompt = { key: "f", kana: "わたしは、がくせい。", tokens: [["私", "わたし", 1], ["は", "", 2], ["、"], ["学生", "がくせい", 3], ["。"]] };
    // O segundo texto foi conferido com um erro e não ficou pronto.
    expect(imeResult([prompt], [2, 1], 5000)).toEqual({ kana: 8, hits: 4, misses: 3, ms: 5000 });
  });

  it("compara o texto do IME com o esperado", () => {
    expect(diffText("私は学生です", "私は学生です")).toEqual([{ text: "私は学生です", ok: true }]);
    expect(diffText("私は学正です", "私は学生です")).toEqual([
      { text: "私は学", ok: true },
      { text: "生", ok: false },
      { text: "です", ok: true },
    ]);
    expect(diffText("", "水")).toEqual([{ text: "水", ok: false }]);
  });

  it("no texto do IME, marca o que sobra e não cobra a pontuação", () => {
    expect(diffText("私は学生ですよ。", "私は学生です。")).toEqual([
      { text: "私は学生です", ok: true },
      { text: "よ", ok: false, extra: true },
      { text: "。", ok: true },
    ]);
    expect(diffText("はいそうです", "はい、そうです。")).toEqual([{ text: "はい、そうです。", ok: true }]);
    expect(diffText("はい、水", "はい、お水。")).toEqual([
      { text: "はい、", ok: true },
      { text: "お", ok: false },
      { text: "水。", ok: true },
    ]);
    // Trocar uma letra por duas ainda é uma troca: só a certa aparece.
    expect(diffText("学正正です", "学生です")).toEqual([
      { text: "学", ok: true },
      { text: "生", ok: false },
      { text: "です", ok: true },
    ]);
  });
});
