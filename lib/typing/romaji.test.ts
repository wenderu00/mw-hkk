import { describe, expect, it } from "vitest";
import * as wanakana from "wanakana";
import { createTyping, guideFor, isTypable, nextKey, optionsAt, press, syllablesOf, targetOf, toRomajiGuide } from "@/lib/typing/romaji";

function type(text: string, keys: string) {
  let state = createTyping(text);
  let misses = 0;
  for (const key of keys) {
    const out = press(state, key);
    if (out.result === "miss") misses++;
    state = out.state;
  }
  return { state, misses, done: state.done };
}

const ok = (text: string, keys: string) => {
  const run = type(text, keys);
  expect({ text, keys, misses: run.misses, done: run.done }).toEqual({ text, keys, misses: 0, done: true });
};

describe("motor de romaji", () => {
  it("aceita as grafias Hepburn e Kunrei", () => {
    for (const keys of ["shi", "si", "ci"]) ok("し", keys);
    for (const keys of ["tsu", "tu"]) ok("つ", keys);
    for (const keys of ["chi", "ti"]) ok("ち", keys);
    for (const keys of ["fu", "hu"]) ok("ふ", keys);
    for (const keys of ["ja", "zya", "jya", "jixya", "zilya"]) ok("じゃ", keys);
    for (const keys of ["sha", "sya", "shixya"]) ok("しゃ", keys);
  });

  it("aceita as grafias menos comuns dos IMEs", () => {
    for (const keys of ["pa-thi-", "pa-t'i-", "pa-texi-", "pa-telyi-"]) ok("パーティー", keys);
    for (const keys of ["dhisuku", "d'isuku"]) ok("ディスク", keys);
    for (const keys of ["windou", "whindou", "uxindou"]) ok("ウィンドウ", keys);
    for (const keys of ["webu", "whebu"]) ok("ウェブ", keys);
    for (const keys of ["fairu", "fwairu", "fuxairu"]) ok("ファイル", keys);
    for (const keys of ["fi", "fwi", "fyi"]) ok("フィ", keys);
    for (const keys of ["ve", "vye"]) ok("ヴェ", keys);
    for (const keys of ["xi", "li", "xyi", "lyi"]) ok("ぃ", keys);
  });

  it("fecha o ん com um n só antes de consoante", () => {
    ok("さんか", "sanka");
    ok("さんか", "sannka");
    ok("さんか", "san'ka");
    ok("ほんや", "honnya");
    ok("おんな", "onnna");
    ok("しんあい", "shinnai");
    ok("げんいん", "genninn");
  });

  it("ignora a barra de espaço, que no IME converte", () => {
    ok("さんか", "sa nn ka ");
  });

  it("não confunde んや com にゃ nem んあ com な", () => {
    expect(type("ほんや", "honya").misses).toBeGreaterThan(0);
    expect(type("しんあい", "shinai").misses).toBeGreaterThan(0);
    expect(type("おんな", "onna").done).toBe(false);
  });

  it("pede nn no fim do texto e aceita n antes de ponto", () => {
    expect(type("ほん", "hon").done).toBe(false);
    ok("ほん", "honn");
    ok("ほん。", "hon.");
  });

  it("dobra a consoante no っ e aceita o っ avulso", () => {
    for (const keys of ["kitte", "kixtute", "kiltsute"]) ok("きって", keys);
    for (const keys of ["matcha", "maccha", "mattya"]) ok("まっちゃ", keys);
    ok("ざっし", "zasshi");
    ok("ざっし", "zassi");
    ok("いっぱい", "ippai");
  });

  it("digita katakana, vogal longa e sílabas estrangeiras", () => {
    ok("コーヒー", "ko-hi-");
    ok("パーティー", "pa-thi-");
    ok("ファイル", "fairu");
    ok("ウィンドウ", "windou");
    ok("ベッド", "beddo");
  });

  it("pula sinais que não se digitam e aceita pontuação e números", () => {
    ok("「はい」と、いう。", "haito,iu.");
    ok("２０にん…", "20ninn");
    ok("Ｔシャツ", "tshatsu");
  });

  it("a pontuação está na tela, então é digitada", () => {
    expect(type("はい。", "hai").done).toBe(false);
    expect(type("はい、", "hais").misses).toBe(1);
  });

  it("conta o erro sem avançar", () => {
    const run = type("か", "sxka");
    expect(run.misses).toBe(2);
    expect(run.done).toBe(true);
  });

  it("mantém o que já foi aceito depois de um erro no meio da sílaba", () => {
    const run = type("きゃ", "kpya");
    expect(run.misses).toBe(1);
    expect(run.done).toBe(true);
  });

  it("sugere a próxima tecla e muda a sugestão conforme a grafia escolhida", () => {
    let state = createTyping("しんぶん");
    expect(toRomajiGuide("しんぶん")).toBe("shinbunn");
    expect(nextKey(state)).toBe("s");
    state = press(state, "s").state;
    expect(nextKey(state)).toBe("h");
    state = press(state, "i").state;
    expect(nextKey(state)).toBe("n");
    state = press(state, "n").state;
    expect(nextKey(state)).toBe("b");
  });

  it("separa as sílabas para a estatística, na escrita do texto", () => {
    const texts = (text: string) => syllablesOf(text).map((syllable) => syllable.text);
    expect(texts("がっこう")).toEqual(["が", "っ", "こ", "う"]);
    expect(texts("きゃくさん")).toEqual(["きゃ", "く", "さ", "ん"]);
    expect(texts("シャツとパーティー")).toEqual(["シャ", "ツ", "と", "パ", "ー", "ティ", "ー"]);
    // Pontuação, algarismos e letras se digitam, mas não são sílabas.
    expect(syllablesOf("「Ｔ、２に」。")).toEqual([{ start: 4, end: 5, text: "に" }]);
  });

  it("a sílaba da vez passa do ん com o n pendente e do っ com a consoante dobrada", () => {
    const target = (text: string, keys: string, wrong?: string) => targetOf(type(text, keys).state, wrong);
    expect(["sa", "san", "sannk"].map((keys) => target("さんか", keys))).toEqual([1, 2, 2]);
    expect(["ki", "kit", "kitt", "kixt"].map((keys) => target("きって", keys))).toEqual([1, 1, 2, 1]);
    // Em "kinen" o "e" era o da sílaba seguinte: o que faltou foi o segundo "n".
    expect([target("きんえん", "kin", "e"), target("きんえん", "kin", "k")]).toEqual([1, 2]);
    expect(target("ほん。", "hon")).toBe(2);
    expect(target("ほん", "hon")).toBe(1);
  });

  it("recusa texto com kanji", () => {
    expect(isTypable("たべもの")).toBe(true);
    expect(isTypable("食べ物")).toBe(false);
  });

  it("toda grafia sugerida bate com a conversão do wanakana", () => {
    const syllables = ["あいうえお", "かきくけこ", "さしすせそ", "たちつてと", "なにぬねの", "はひふへほ", "まみむめも", "やゆよ", "らりるれろ", "わを", "がぎぐげご", "ざじずぜぞ", "だぢづでど", "ばびぶべぼ", "ぱぴぷぺぽ"]
      .join("")
      .split("")
      .concat("きゃ きゅ きょ しゃ しゅ しょ ちゃ ちゅ ちょ にゃ にゅ にょ ひゃ ひゅ ひょ みゃ みゅ みょ りゃ りゅ りょ ぎゃ ぎゅ ぎょ じゃ じゅ じょ びゃ びゅ びょ ぴゃ ぴゅ ぴょ".split(" "));
    for (const kana of syllables) {
      for (const option of optionsAt([...kana], 0).filter((o) => o.size === [...kana].length)) {
        // Nos IMEs, "qu" é く e "ci" é し. O wanakana lê o c como k.
        if (/^(qu|c[^h])/.test(option.keys)) continue;
        expect([kana, option.keys, wanakana.toHiragana(option.keys)]).toEqual([kana, option.keys, kana]);
      }
    }
  });

  it("o guia inteiro sempre digita o texto sem erro", () => {
    for (const text of ["きょうはいいてんきですね。", "しゅっぱつ", "ジュースをのんだ", "こんにちは", "ぜんいん", "てんのう", "あんない", "ヴァイオリン", "れんしゅう、しよう！"]) {
      const keys = guideFor(createTyping(text)).map((unit) => unit.keys).join("");
      ok(text, keys);
    }
  });
});
