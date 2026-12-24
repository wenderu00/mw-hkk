import { describe, expect, it } from "vitest";
import { splitRuby } from "@/lib/furigana";

const show = (surface: string, reading: string | null) =>
  splitRuby(surface, reading)
    .map((part) => (part.ruby ? `${part.text}(${part.ruby})` : part.text))
    .join(" ");

describe("furigana", () => {
  it.each([
    ["食べ物", "たべもの", "食(た) べ 物(もの)"],
    ["戻ります", "もどります", "戻(もど) ります"],
    ["お祭り", "おまつり", "お 祭(まつ) り"],
    ["学校", "がっこう", "学校(がっこう)"],
    ["ペン", "", "ペン"],
    ["今日", null, "今日"],
  ])("%s", (surface, reading, expected) => expect(show(surface, reading)).toBe(expected));

  it("sem encaixe, põe a leitura sobre a palavra toda", () => {
    expect(show("大人しい", "おとな")).toBe("大人しい(おとな)");
  });
});
