import { describe, expect, it } from "vitest";
import { romajiToKana } from "@/lib/typing/convert";
import { toRomajiGuide } from "@/lib/typing/romaji";

/** Simula o campo: converte de novo a cada tecla. */
const live = (keys: string) => [...keys].reduce((value, key) => romajiToKana(value + key), "");

describe("conversão ao digitar", () => {
  it.each([
    ["tabemasu", "たべます"],
    ["honnya", "ほんや"],
    ["konnnichiha", "こんにちは"],
    ["konnichiha", "こんいちは"],
    ["sanka", "さんか"],
    ["kitte", "きって"],
    ["matcha", "まっちゃ"],
    ["zasshi", "ざっし"],
    ["ko-hi-", "こーひー"],
    ["pa-thi-", "ぱーてぃー"],
    ["pa-t'i-", "ぱーてぃー"],
    ["fwairu", "ふぁいる"],
    ["whindou", "うぃんどう"],
    ["kyou", "きょう"],
    ["hai.", "はい。"],
  ])("%s vira %s", (keys, kana) => expect(live(keys)).toBe(kana));

  it("deixa a sílaba incompleta em letras e fecha o n no fim só quando pedido", () => {
    expect(live("tabem")).toBe("たべm");
    expect(live("hon")).toBe("ほn");
    expect(romajiToKana("ほn", true)).toBe("ほん");
  });

  it("não mexe em texto que já veio de um IME", () => {
    expect(romajiToKana("食べました")).toBe("食べました");
  });

  it("é o inverso do guia do treino de digitação", () => {
    for (const text of ["しゅっぱつ", "あんない", "ぜんいん", "ぎゅうにゅう", "こんやく", "ちょっと", "ふぁいと", "てんのう"]) {
      expect(live(toRomajiGuide(text))).toBe(text);
    }
  });
});
