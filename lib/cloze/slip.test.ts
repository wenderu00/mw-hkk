import { describe, expect, it } from "vitest";
import { typingSlip } from "@/lib/cloze/answer";
import { romajiToKana } from "@/lib/typing/convert";

/** O que o campo mostra depois de cada tecla. */
const live = (keys: string) => [...keys].reduce((value, key) => romajiToKana(value + key), "");
const slip = (kana: string, keys: string) => typingSlip(live(keys), [kana]);

describe("tropeço de digitação no Estudar", () => {
  it.each([
    ["ちょっと", "chyotto", "chotto"],
    ["きょう", "kiyou", "kyou"],
    ["ちょっと", "chiyotto", "chotto"],
    ["きんようび", "kinyoubi", "kinnyoubi"],
    ["こんにゃく", "konnyaku", "konnnyaku"],
    ["きって", "kite", "kitte"],
    ["コーヒー", "koohii", "ko-hi-"],
    ["しんぶん", "shimbun", "shinbunn"],
  ])("%s digitado %s: aponta %s", (kana, keys, right) => expect(slip(kana, keys)).toBe(right));

  it("usa a leitura quando a lacuna tem kanji", () => {
    expect(typingSlip("きにょうび", ["金曜日", "きんようび", 1])).toBe("kinnyoubi");
  });

  it("não chama de tropeço uma palavra diferente", () => {
    expect(slip("きょう", "ashita")).toBeUndefined();
    expect(slip("たべます", "tabemashita")).toBeUndefined();
    expect(typingSlip("昨日", ["今日", "きょう", 1])).toBeUndefined();
  });
});
