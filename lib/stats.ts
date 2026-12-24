import { addDays, dayKey } from "@/lib/dates";
import { db, type DayStats, type TypingRound, type WordProgress, type WordSource } from "@/lib/db";
import type { Word } from "@/lib/data/types";
import { bringForward, newProgress, review, type Outcome } from "@/lib/srs";

const emptyDay = (date: string): DayStats => ({ date, reviews: 0, correct: 0, newWords: 0, points: 0, kana: 0, typingMs: 0 });

async function addToDay(at: number, change: Partial<Omit<DayStats, "date">>) {
  const date = dayKey(at);
  const day = (await db.days.get(date)) ?? emptyDay(date);
  for (const [key, amount] of Object.entries(change) as [keyof Omit<DayStats, "date">, number][]) day[key] += amount;
  await db.days.put(day);
}

/** Pontos de uma resposta: digitar vale o dobro, dica corta pela metade e sequência dá bônus. */
export function pointsFor({ correct, typed = false, helped = false }: Outcome, combo: number) {
  if (!correct) return 0;
  const base = typed ? 8 : 4;
  return (helped ? base / 2 : base) + Math.min(5, Math.floor(combo / 5));
}

export type AnswerRecord = {
  word: Word;
  outcome: Outcome;
  sentenceId?: number;
  points: number;
  /** Muda a agenda da palavra. Falso nos treinos de gramática e na repetição de um erro. */
  tracked: boolean;
  source: WordSource;
  at?: number;
};

export function recordAnswer({ word, outcome, sentenceId, points, tracked, source, at = Date.now() }: AnswerRecord) {
  return db.transaction("rw", db.words, db.days, async () => {
    let introduced = false;
    if (tracked) {
      const current = await db.words.get(word.i);
      introduced = !current || current.lastAt === 0;
      await db.words.put(review(current ?? newProgress(word.i, word.l, source, at), outcome, at, sentenceId));
    }
    await addToDay(at, { reviews: 1, correct: outcome.correct ? 1 : 0, newWords: introduced ? 1 : 0, points });
  });
}

/** Põe a palavra na fila de hoje: nova entrada, ou revisão adiantada se já existe. */
export async function queueWord(word: Word, source: WordSource, at = Date.now()) {
  return db.transaction("rw", db.words, async () => {
    const current = await db.words.get(word.i);
    await db.words.put(current ? bringForward(current, at) : newProgress(word.i, word.l, source, at));
    return current ? "adiantada" : "adicionada";
  });
}

export type KanaTally = Map<string, { hits: number; misses: number; ms: number }>;

/** Guarda uma rodada de digitação, com o acerto de cada sílaba. */
export function recordRound(round: Omit<TypingRound, "id" | "at">, tally: KanaTally, at = Date.now()) {
  return db.transaction("rw", db.rounds, db.kana, db.days, async () => {
    await db.rounds.add({ ...round, at });
    for (const [kana, add] of tally) {
      const row = (await db.kana.get(kana)) ?? { kana, hits: 0, misses: 0, ms: 0 };
      await db.kana.put({ kana, hits: row.hits + add.hits, misses: row.misses + add.misses, ms: row.ms + add.ms });
    }
    await addToDay(at, { kana: round.kana, typingMs: round.ms, points: Math.round(round.kana / 4) });
  });
}

/** Houve estudo nesse dia, de frases ou de digitação? */
export const isActive = (day: DayStats | undefined) => Boolean(day && (day.reviews > 0 || day.kana > 0));

/** Dias seguidos de estudo. Hoje ainda sem estudo não quebra a sequência. */
export function streakOf(days: readonly DayStats[], today: string) {
  const active = new Set(days.filter(isActive).map((day) => day.date));
  let cursor = active.has(today) ? today : addDays(today, -1);
  let streak = 0;
  while (active.has(cursor)) {
    streak++;
    cursor = addDays(cursor, -1);
  }
  return streak;
}

export const kpm = (kana: number, ms: number) => (ms > 0 ? Math.round(kana / (ms / 60000)) : 0);
export const accuracy = (hits: number, misses: number) => (hits + misses > 0 ? Math.round((hits / (hits + misses)) * 100) : 0);

/** Palavras que a pessoa mais erra, com pelo menos dois erros. */
export const hardWords = (progress: readonly WordProgress[], limit = 10) =>
  progress
    .filter((item) => item.wrong >= 2)
    .sort((a, b) => b.wrong / (b.correct + b.wrong) - a.wrong / (a.correct + a.wrong) || b.wrong - a.wrong)
    .slice(0, limit);
