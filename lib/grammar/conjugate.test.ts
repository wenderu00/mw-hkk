import { describe, expect, it } from "vitest";
import type { Word } from "@/lib/data/types";
import { conjugations, formOf } from "@/lib/grammar/conjugate";

const word = (k: string, r: string, p: string): Word => ({ i: 1, k, r, p, g: "", l: 5 });
const taberu = word("食べる", "たべる", "v1,vt");
const iku = word("行く", "いく", "v5k-s,vi");
const kuru = word("来る", "くる", "vk,vi");
const suru = word("為る", "する", "vs-i");
const nomu = word("飲む", "のむ", "v5m,vt");
const kau = word("買う", "かう", "v5u,vt");

describe("conjugação", () => {
  it("ichidan e godan", () => {
    expect(conjugations(taberu, "kanji")).toMatchObject({ mashita: "食べました", nai: "食べない", ba: "食べれば" });
    expect(conjugations(nomu, "kana")).toMatchObject({ te: "のんで", nai: "のまない", potential: "のめる", volitional: "のもう" });
    expect(conjugations(kau, "kanji")).toMatchObject({ nai: "買わない", ta: "買った" });
  });

  it("irregulares", () => {
    expect(conjugations(iku, "kanji")).toMatchObject({ te: "行って", ta: "行った", masu: "行きます" });
    expect(conjugations(kuru, "kana")).toMatchObject({ nai: "こない", mashita: "きました", ba: "くれば" });
    expect(conjugations(kuru, "kanji")).toMatchObject({ nai: "来ない", mashita: "来ました", potential: "来られる" });
    expect(conjugations(suru, "kanji")).toMatchObject({ te: "して", potential: "できる" });
  });

  it("reconhece a forma de um trecho", () => {
    expect(formOf(taberu, "食べました")).toEqual({ form: "mashita", script: "kanji" });
    expect(formOf(nomu, "のんで")).toEqual({ form: "te", script: "kana" });
    expect(formOf(taberu, "食べる")).toBeUndefined();
    expect(formOf(word("水", "みず", "n"), "水")).toBeUndefined();
  });
});
