import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { acceptedAnswers, judge } from "@/lib/cloze/answer";
import { buildConjugation, buildParticles, buildReview, buildSprint, choicesFor, freshWords, interleave, placesOf, splitSession } from "@/lib/cloze/session";
import type { LevelCorpus } from "@/lib/data/corpus";
import type { LevelData, Word } from "@/lib/data/types";
import { conjugations } from "@/lib/grammar/conjugate";
import { newProgress, review } from "@/lib/srs";
import { seeded } from "@/lib/random";
import { romajiToKana } from "@/lib/typing/convert";

const read = <T,>(name: string) => JSON.parse(readFileSync(`public/data/${name}.json`, "utf8")) as T;
const dictionary = new Map(read<{ words: Word[] }>("words").words.map((word) => [word.i, word]));
const corpusOf = (data: LevelData): LevelCorpus => ({ ...data, sentences: new Map(data.sentences.map((s) => [s.id, s])) });
const data = read<LevelData>("n5");
const n5 = corpusOf(data);
const now = Date.UTC(2026, 11, 23, 15);
const base = { corpora: [n5], levels: [5] as const, dictionary, today: "2026-12-23", size: 20 };
const wordOf = (form: string) => [...dictionary.values()].find((word) => (word.k === form || word.r === form) && word.l > 0)!;

describe("sessão de revisão", () => {
  it("começa só com palavras novas, até o limite do dia", () => {
    const cards = buildReview({ ...base, progress: [], newLeft: 8, rng: seeded(1) });
    expect(cards).toHaveLength(8);
    expect(cards.every((card) => card.isNew && card.tracked)).toBe(true);
  });

  it("toda carta tem quatro alternativas diferentes com uma só certa", () => {
    const cards = buildReview({ ...base, progress: [], newLeft: 300, size: 300, rng: seeded(2) });
    expect(cards.length).toBeGreaterThan(290);
    for (const card of cards) {
      const token = card.sentence.t[card.target]!;
      expect(new Set(card.choices).size).toBe(4);
      expect(card.choices.filter((choice) => judge(choice, token, card.word) === "certa")).toEqual([token[0]]);
    }
  });

  it("põe as revisões vencidas e deixa as futuras de fora", () => {
    const [a, b] = data.items;
    const due = { ...newProgress(a!.w, 5, "cloze", now - 1000), lastAt: now - 1000 };
    const later = review(newProgress(b!.w, 5, "cloze", now), { correct: true }, now, 1);
    const cards = buildReview({ ...base, progress: [due, later], newLeft: 0 });
    expect(cards.map((card) => card.word.i)).toEqual([a!.w]);
    expect(cards[0]!.isNew).toBe(false);
  });

  it("um sinônimo não aparece como alternativa errada", () => {
    // 出かける e 出る também são "partir", como o segundo significado de 行く.
    const go = wordOf("行く");
    const offered = Array.from({ length: 300 }, (_, seed) => choicesFor(["行く", "いく", go.i], go, n5, dictionary, seeded(seed))).flat();
    expect(new Set(offered).size).toBeGreaterThan(50);
    for (const form of offered) expect(form).not.toMatch(/^(出か|出る|出ま|出て|出た)/);
  });

  it("troca a frase a cada revisão", () => {
    const item = data.items.find((candidate) => candidate.s.length > 1)!;
    const seen = item.s.slice(0, 1).map(([id]) => id);
    const progress = { ...newProgress(item.w, 5, "cloze", now), lastAt: now - 1, seen };
    const [card] = buildReview({ ...base, progress: [progress], newLeft: 0 });
    expect(seen).not.toContain(card!.sentence.id);
  });

  it("uma palavra sem frase vira cartão de vocabulário e sai da fila", () => {
    const word = [...dictionary.values()].find((candidate) => candidate.l === 1 && candidate.k && !placesOf(candidate.i, [n5]).length)!;
    const [card] = buildReview({ ...base, progress: [newProgress(word.i, 1, "manual", now)], newLeft: 0 });
    expect(card).toMatchObject({ word, target: 0, tracked: true, sentence: { pt: word.g } });
    expect(card!.choices).toHaveLength(4);
    expect(judge(word.r, card!.sentence.t[0]!, word)).toBe("certa");
  });

  it("um nível carregado só para revisar não dá palavras novas", () => {
    const n1 = corpusOf(read<LevelData>("n1"));
    const old = { ...newProgress(n1.items[0]!.w, 1, "manual", now), lastAt: now - 1 };
    const input = { ...base, corpora: [n5, n1], progress: [old] };
    const levelsIn = (cards: { word: Word }[]) => new Set(cards.map((card) => card.word.l));
    expect(levelsIn(buildReview({ ...input, newLeft: 5 }))).toEqual(new Set([5, 1]));
    expect(levelsIn(buildSprint({ ...input, size: 60, rng: seeded(4) }))).toEqual(new Set([5]));

    const everything = n5.items.map((item) => newProgress(item.w, 5, "cloze", now));
    expect(freshWords({ ...input, progress: everything })).toEqual([]);
  });

  it("contra o relógio, as palavras comuns completam uma lista curta de estudadas", () => {
    const studied = n5.items.slice(200, 220).map((item) => ({ ...newProgress(item.w, 5, "cloze", now), lastAt: now }));
    const cards = buildSprint({ ...base, size: 60, progress: studied, rng: seeded(5) });
    const ids = cards.map((card) => card.word.i);
    expect(new Set(ids).size).toBe(60);
    expect(new Set(ids.slice(0, 20))).toEqual(new Set(studied.map((item) => item.id)));
    // Duas por segundo, para quem responde rápido não ficar sem frases.
    expect(buildSprint({ ...base, size: 120, progress: studied, rng: seeded(5) })).toHaveLength(120);
  });

  it("reparte a sessão entre revisões e novas", () => {
    expect(splitSession(20, 50, 10)).toEqual({ reviews: 15, news: 5 });
    expect(splitSession(20, 5, 10)).toEqual({ reviews: 5, news: 10 });
    expect(splitSession(20, 50, 0)).toEqual({ reviews: 20, news: 0 });
    expect(interleave([1, 2, 3, 4], ["a", "b"] as never[])).toHaveLength(6);
  });
});

describe("treinos de gramática", () => {
  it("partículas: a resposta está entre as alternativas e a lacuna é uma partícula", () => {
    const cards = buildParticles({ ...base, rng: seeded(3) });
    expect(cards).toHaveLength(20);
    for (const card of cards) {
      expect(card.choices).toContain(card.sentence.t[card.target]![0]);
      expect(new Set(card.choices).size).toBe(4);
      expect(card.word.p).toContain("prt");
    }
  });

  it("conjugação: pede uma forma com nome e oferece outras formas do mesmo verbo", () => {
    const cards = buildConjugation({ ...base, rng: seeded(4) });
    expect(cards).toHaveLength(20);
    for (const card of cards) {
      expect(card.ask?.form).toBeTruthy();
      expect(new Set(card.choices).size).toBe(4);
      expect(card.choices).toContain(card.sentence.t[card.target]![0]);
    }
  });

  it("conjugação: o pedido usa a escrita da frase e cita todas as formas possíveis", () => {
    const cards = Array.from({ length: 40 }, (_, seed) => buildConjugation({ ...base, rng: seeded(seed) })).flat();
    expect(cards.some((card) => card.ask!.base === "する")).toBe(true);
    expect(cards.filter((card) => card.ask!.base === "為る")).toEqual([]);
    const eaten = cards.filter((card) => conjugations(card.word, "kana")?.potential === conjugations(card.word, "kana")?.passive && /られる$/.test(card.sentence.t[card.target]![0]));
    expect(eaten.length).toBeGreaterThan(0);
    for (const card of eaten) expect(card.ask!.form).toBe("potencial (conseguir) ou passiva");
  });
});

describe("correção", () => {
  const taberu = { i: 1, k: "食べる", r: "たべる", g: "comer", p: "v1,vt", l: 5 } as Word;
  it("aceita kanji, kana, katakana e romaji com n no fim", () => {
    expect(judge("食べました", ["食べました", "たべました", 1], taberu)).toBe("certa");
    expect(judge("たべました ", ["食べました", "たべました", 1], taberu)).toBe("certa");
    expect(judge("わいん", ["ワイン", "", 2])).toBe("certa");
    expect(judge("ほn", ["本", "ほん", 3])).toBe("certa");
    expect(judge("よん", ["四", "し", 4, ["よん"]])).toBe("certa");
  });
  it("aceita o kanji do dicionário numa lacuna em kana, na mesma forma", () => {
    const word = (k: string, r: string, p: string, x?: string[]): Word => ({ i: 1, k, r, p, g: "", l: 5, x });
    const accepts = (answer: string, surface: string, entry: Word) => expect([answer, judge(answer, [surface, "", 1], entry)]).toEqual([answer, "certa"]);
    accepts("分かりません", "わかりません", word("分かる", "わかる", "v5r"));
    accepts("来ました", "きました", word("来る", "くる", "vk"));
    accepts("持って来ない", "もってこない", word("持って来る", "もってくる", "vk"));
    accepts("良かった", "よかった", word("良い", "いい", "adj-ix"));
    accepts("お茶碗", "おちゃわん", word("茶碗", "ちゃわん", "n"));
    accepts("御飯", "ごはん", word("ご飯", "ごはん", "n", ["御飯"]));
    expect(judge("入り口", ["入口", "いりぐち", 1], word("入り口", "いりぐち", "n"))).toBe("certa");
    // 早い e 速い são a mesma palavra no dicionário, mas a frase com 速い fala de velocidade.
    const fast = word("早い", "はやい", "adj-i", ["速い"]);
    accepts("速く", "はやく", fast);
    expect(judge("早い", ["速い", "はやい", 1], fast)).toBe("forma");
    expect(judge("分かる", ["わかりません", "", 1], word("分かる", "わかる", "v5r"))).toBe("forma");
    expect(judge("来ました", ["いきました", "", 1], word("行く", "いく", "v5k-s"))).toBe("errada");
  });
  it("aceita uma sigla, que o campo converte enquanto a pessoa digita", () => {
    for (const [surface, keys] of [["FBI", "FBI"], ["ＯＫ", "ok"], ["Ｔシャツ", "tshatsu"]] as const) {
      const field = [...keys].reduce((text, key) => romajiToKana(text + key), "");
      expect([surface, field, judge(field, [surface])]).toEqual([surface, field, "certa"]);
      expect(judge(surface, [surface])).toBe("certa");
    }
  });
  it("separa forma errada de palavra errada", () => {
    expect(judge("たべる", ["食べました", "たべました", 1], taberu)).toBe("forma");
    expect(judge("のみました", ["食べました", "たべました", 1], taberu)).toBe("errada");
    expect(judge("", ["食べました", "たべました", 1], taberu)).toBe("errada");
    expect(acceptedAnswers(["は", "", 5])).toEqual(["は"]);
  });
});
