import { describe, expect, it } from "vitest";
import type { WordUses } from "@/lib/data/types";
import type { DayStats } from "@/lib/db";
import { coverageRows, forecast, heatmap, levelRows, speedByDay } from "@/lib/progress";
import { newProgress, recallOf, review } from "@/lib/srs";

const now = new Date(2026, 11, 23, 10).getTime();
const day = (date: string, reviews: number, kana = 0): DayStats => ({ date, reviews, kana, correct: 0, newWords: 0, points: 0, typingMs: 0 });

describe("números do progresso", () => {
  it("monta as semanas até hoje, uma quarta-feira", () => {
    const weeks = heatmap([day("2026-12-23", 30), day("2026-12-20", 0, 16)], "2026-12-23", 4);
    expect(weeks.map((week) => week.length)).toEqual([7, 7, 7, 7]);
    expect(weeks[3]!.map((cell) => cell?.date ?? null)).toEqual(["2026-12-20", "2026-12-21", "2026-12-22", "2026-12-23", null, null, null]);
    expect(weeks[3]![3]).toMatchObject({ amount: 30, step: 3 });
    expect(weeks[3]![0]).toMatchObject({ amount: 2, step: 1 });
  });

  it("separa aprendendo de dominadas e ignora palavras só adicionadas", () => {
    const learning = review(newProgress(1, 5, "cloze", now), { correct: true }, now);
    const rows = levelRows([learning, newProgress(2, 5, "manual", now)]);
    expect(rows[0]).toEqual({ Nível: "N5", dominadas: 0, aprendendo: 1 });
  });

  it("mede a cobertura pelo uso de cada palavra e pela chance de lembrar", () => {
    const uses = { n5: [[1, 30], [2, 10]], n4: [[2, 5]], n3: [[3, 5]], n2: [], n1: [] } as WordUses;
    const known = review(newProgress(1, 5, "cloze", now), { correct: true }, now);
    const rows = coverageRows([known, newProgress(2, 5, "manual", now)], uses, "2026-12-23");
    expect(rows.map((row) => row.level)).toEqual([5, 4, 3, 2, 1]);
    expect(rows[0]!.percent).toBeCloseTo(75 * recallOf(known, "2026-12-23"));
    expect(rows.slice(1).map((row) => row.percent)).toEqual([0, 0, 0, 0]);
  });

  it("a chance de lembrar cai com os dias, e errar hoje não vale como saber", () => {
    const right = review(newProgress(1, 5, "cloze", now), { correct: true }, now);
    const wrong = review(newProgress(1, 5, "cloze", now), { correct: false }, now);
    const [today, week, year] = ["2026-12-23", "2026-12-30", "2027-12-23"].map((day) => recallOf(right, day));
    expect(today).toBeGreaterThan(0.9);
    expect(week).toBeLessThan(today!);
    expect(year).toBeLessThan(week!);
    expect(recallOf(wrong, "2026-12-23")).toBeLessThan(0.8);
  });

  it("junta atrasadas em hoje na previsão", () => {
    const on = (due: string) => ({ ...newProgress(1, 5, "cloze", now), due });
    const rows = forecast([on("2026-12-18"), on("2026-12-24"), on("2027-01-22")], "2026-12-23");
    expect(rows.map((row) => row.revisoes)).toEqual([1, 1, 0, 0, 0, 0, 0]);
    expect(rows.slice(0, 3).map((row) => row.Dia)).toEqual(["hoje", "24/12", "25/12"]);
  });

  it("calcula a velocidade do dia pelo total, não pela média das rodadas", () => {
    const round = { id: 1, lesson: "x", title: "X", hits: 0, misses: 0 };
    const rows = speedByDay([{ ...round, at: now, kana: 100, ms: 60_000 }, { ...round, at: now, kana: 20, ms: 60_000 }]);
    expect(rows).toEqual([{ Dia: "23/12", velocidade: 60 }]);
  });
});
