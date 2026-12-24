import { addDays, dayKey, daysBetween } from "@/lib/dates";
import type { DayStats, TypingRound, WordProgress } from "@/lib/db";
import { LEVELS, type WordUses } from "@/lib/data/types";
import { recallOf, stageOf } from "@/lib/srs";
import { kpm } from "@/lib/stats";

export type HeatDay = { date: string; reviews: number; kana: number; amount: number; step: 0 | 1 | 2 | 3 | 4 | 5 };

/** Esforço do dia numa medida só: uma frase vale como 8 sílabas digitadas. */
export const effortOf = (day: DayStats | undefined) => (day ? day.reviews + Math.round(day.kana / 8) : 0);

/** Semanas de domingo a sábado, da mais antiga à atual. Dias futuros ficam de fora. */
export function heatmap(days: readonly DayStats[], today: string, weeks: number): (HeatDay | null)[][] {
  const byDate = new Map(days.map((day) => [day.date, day]));
  const [year, month, date] = today.split("-").map(Number);
  const weekday = new Date(year!, month! - 1, date!, 12).getDay();
  const first = addDays(today, -weekday - (weeks - 1) * 7);
  return Array.from({ length: weeks }, (_, week) =>
    Array.from({ length: 7 }, (_, day) => {
      const key = addDays(first, week * 7 + day);
      if (key > today) return null;
      const stats = byDate.get(key);
      const amount = effortOf(stats);
      const step = amount === 0 ? 0 : amount < 10 ? 1 : amount < 25 ? 2 : amount < 50 ? 3 : amount < 90 ? 4 : 5;
      return { date: key, reviews: stats?.reviews ?? 0, kana: stats?.kana ?? 0, amount, step };
    }),
  );
}

export const levelRows = (progress: readonly WordProgress[]) =>
  LEVELS.map((level) => {
    const words = progress.filter((item) => item.level === level && item.lastAt > 0);
    const mastered = words.filter((item) => stageOf(item) === "dominada").length;
    return { Nível: `N${level}`, dominadas: mastered, aprendendo: words.length - mastered };
  });

/**
 * Cobertura de leitura: das palavras escritas nas frases de cada nível, repetições incluídas, a parte que a pessoa
 * deve lembrar hoje. は conta mil vezes porque aparece mil vezes: é assim que os estudos de cobertura medem.
 */
export function coverageRows(progress: readonly WordProgress[], uses: WordUses, today: string) {
  const recall = new Map(progress.map((item) => [item.id, recallOf(item, today)]));
  return LEVELS.map((level) => {
    let total = 0;
    let known = 0;
    for (const [id, count] of uses[`n${level}`]) {
      total += count;
      known += count * (recall.get(id) ?? 0);
    }
    return { level, percent: total ? (known / total) * 100 : 0 };
  });
}

/** Velocidade média de cada dia com treino, nos últimos `limit` dias treinados. */
export function speedByDay(rounds: readonly TypingRound[], limit = 30) {
  const days = new Map<string, { kana: number; ms: number }>();
  for (const round of [...rounds].sort((a, b) => a.at - b.at)) {
    const key = dayKey(round.at);
    const day = days.get(key) ?? { kana: 0, ms: 0 };
    days.set(key, { kana: day.kana + round.kana, ms: day.ms + round.ms });
  }
  return [...days].slice(-limit).map(([date, day]) => ({ Dia: shortDate(date), velocidade: kpm(day.kana, day.ms) }));
}

export const shortDate = (key: string) => key.split("-").slice(1).reverse().join("/");

/** Revisões que vencem hoje (com as atrasadas) e em cada um dos próximos dias. */
export function forecast(progress: readonly WordProgress[], today: string, length = 7) {
  const counts = Array.from({ length }, () => 0);
  for (const item of progress) {
    const day = Math.max(0, daysBetween(today, item.due));
    if (day < length) counts[day]!++;
  }
  return counts.map((revisoes, index) => ({ Dia: index === 0 ? "hoje" : shortDate(addDays(today, index)), revisoes }));
}
