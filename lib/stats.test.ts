import "fake-indexeddb/auto";
import Dexie from "dexie";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Word } from "@/lib/data/types";
import { dayKey, daysBetween } from "@/lib/dates";
import { db, HkkDatabase, type DayStats } from "@/lib/db";
import { bringForward, gradeFor, MASTERED_DAYS, newProgress, review, stageOf } from "@/lib/srs";
import { pointsFor, queueWord, recordAnswer, recordRound, streakOf } from "@/lib/stats";

const word: Word = { i: 42, k: "水", r: "みず", g: "água", p: "n", l: 5 };
const DAY = 86_400_000;
const now = new Date(2026, 11, 23, 10).getTime();

beforeEach(() => Promise.all(db.tables.map((table) => table.clear())));

const noon = (day: string) => new Date(`${day}T12:00`).getTime();

describe("agenda de revisão", () => {
  afterEach(() => {
    process.env.TZ = "America/Sao_Paulo";
  });

  it("acertar afasta a próxima revisão em dias, e errar traz de volta para perto", () => {
    let item = newProgress(42, 5, "cloze", now);
    const intervals: number[] = [];
    let day = "2026-12-23";
    for (let i = 0; i < 5; i++) {
      item = review(item, { correct: true }, noon(day));
      intervals.push(daysBetween(day, item.due));
      day = item.due;
    }
    expect(intervals[0]).toBeGreaterThanOrEqual(1);
    expect([...intervals].sort((a, b) => a - b)).toEqual(intervals);
    expect(stageOf(item)).toBe("dominada");
    const failed = review(item, { correct: false }, noon(day));
    expect(daysBetween(day, failed.due)).toBeLessThan(MASTERED_DAYS);
    expect(stageOf(failed)).toBe("aprendendo");
  });

  it("a revisão vale desde o começo do dia dela, mesmo para quem estudou à noite", () => {
    const night = new Date(2026, 11, 23, 22).getTime();
    expect(review(newProgress(42, 5, "cloze", night), { correct: false }, night).due).toBe("2026-12-24");
  });

  it("vale o dia do lugar onde a pessoa está, mesmo depois de uma viagem", () => {
    const night = new Date(2026, 11, 23, 22).getTime();
    const item = review(newProgress(42, 5, "cloze", night), { correct: false }, night);
    process.env.TZ = "Asia/Tokyo";
    const morning = new Date(2026, 11, 24, 8).getTime();
    expect(new Date(morning).getTimezoneOffset()).toBe(-540);
    expect(item.due <= dayKey(morning)).toBe(true);
    expect(review(item, { correct: false }, morning).due).toBe("2026-12-25");
  });

  it("uma noite entre duas revisões conta como um dia, mesmo quando o UTC já virou", () => {
    const night = new Date(2026, 11, 23, 22).getTime();
    const morning = new Date(2026, 11, 24, 8).getTime();
    const first = review(newProgress(42, 5, "cloze", night), { correct: false }, night);
    const second = review(first, { correct: true }, morning);
    expect(second.card.elapsed_days).toBe(1);
    expect(second.card.stability).toBeGreaterThan(first.card.stability);
  });

  it("um relógio que volta no tempo não perde a resposta", () => {
    const first = review(newProgress(42, 5, "cloze", now), { correct: true }, now);
    const second = review(first, { correct: true }, now - 2 * DAY);
    expect(second.correct).toBe(2);
    expect(second.due > "2026-12-23").toBe(true);
  });

  it("dá nota pela ajuda e pela rapidez", () => {
    expect(gradeFor({ correct: false })).toBe(1);
    expect(gradeFor({ correct: true, helped: true, typed: true, ms: 1000 })).toBe(2);
    expect(gradeFor({ correct: true, ms: 1000 })).toBe(3);
    expect(gradeFor({ correct: true, typed: true, ms: 1000 })).toBe(4);
  });

  it("adianta uma revisão futura e não mexe numa vencida", () => {
    const later = review(newProgress(42, 5, "cloze", now), { correct: true }, now);
    expect(bringForward(later, now).due).toBe("2026-12-23");
    const due = newProgress(42, 5, "cloze", now - DAY);
    expect(bringForward(due, now)).toBe(due);
  });
});

describe("registro de estudo", () => {
  it("cria a palavra na primeira resposta e soma o dia", async () => {
    const answer = { word, sentenceId: 7, source: "cloze" as const, at: now };
    await recordAnswer({ ...answer, outcome: { correct: true }, points: 4, tracked: true });
    await recordAnswer({ ...answer, outcome: { correct: false }, points: 0, tracked: false });
    expect(await db.words.get(42)).toMatchObject({ correct: 1, wrong: 0, seen: [7], level: 5 });
    expect(await db.days.get(dayKey(now))).toMatchObject({ reviews: 2, correct: 1, newWords: 1, points: 4 });
  });

  it("palavra adicionada à mão conta como nova só quando é respondida", async () => {
    expect(await queueWord(word, "manual", now)).toBe("adicionada");
    expect(await db.days.count()).toBe(0);
    await recordAnswer({ word, outcome: { correct: true }, points: 4, tracked: true, source: "cloze", at: now });
    expect((await db.days.get(dayKey(now)))!.newWords).toBe(1);
    expect((await db.words.get(42))!.source).toBe("manual");
    expect(await queueWord(word, "digitacao", now)).toBe("adiantada");
    expect((await db.words.get(42))!.due).toBe("2026-12-23");
  });

  it("um banco da versão 1 troca o horário da revisão pelo dia", async () => {
    const old = new Dexie("antigo");
    old.version(1).stores({ words: "id, due, level, lastAt", days: "date", rounds: "++id, at, lesson", kana: "kana", texts: "++id, createdAt", kv: "key" });
    await old.table("words").add({ ...newProgress(42, 5, "cloze", now), due: new Date(2026, 11, 25).getTime() });
    old.close();
    const current = new HkkDatabase("antigo");
    expect(await current.words.get(42)).toMatchObject({ id: 42, due: "2026-12-25", correct: 0 });
    current.close();
  });

  it("soma as sílabas das rodadas de digitação", async () => {
    const round = { lesson: "x", title: "X", kana: 40, ms: 60_000, hits: 70, misses: 3 };
    const tally = new Map([["か", { hits: 3, misses: 1, ms: 900 }]]);
    await recordRound(round, tally, now);
    await recordRound(round, tally, now);
    expect(await db.kana.get("か")).toEqual({ kana: "か", hits: 6, misses: 2, ms: 1800 });
    expect(await db.days.get(dayKey(now))).toMatchObject({ kana: 80, typingMs: 120_000, points: 20 });
    expect(await db.rounds.count()).toBe(2);
  });

  it("conta a sequência de dias sem quebrar antes do estudo de hoje", () => {
    const day = (date: string, reviews = 1): DayStats => ({ date, reviews, correct: 0, newWords: 0, points: 0, kana: 0, typingMs: 0 });
    const days = [day("2026-12-19"), day("2026-12-21"), day("2026-12-22")];
    expect(streakOf(days, "2026-12-23")).toBe(2);
    expect(streakOf([...days, day("2026-12-23")], "2026-12-23")).toBe(3);
    expect(streakOf(days, "2026-12-25")).toBe(0);
    expect(streakOf([day("2026-12-31"), day("2027-01-01")], "2027-01-01")).toBe(2);
  });

  it("pontua mais quem digita e menos quem pede dica", () => {
    expect(pointsFor({ correct: true }, 0)).toBe(4);
    expect(pointsFor({ correct: true, typed: true }, 10)).toBe(10);
    expect(pointsFor({ correct: true, typed: true, helped: true }, 0)).toBe(4);
    expect(pointsFor({ correct: false, typed: true }, 50)).toBe(0);
  });
});
