import { createEmptyCard, fsrs, Rating, State, type Card, type Grade } from "ts-fsrs";
import type { Level } from "@/lib/data/types";
import { dayKey, daysBetween } from "@/lib/dates";
import type { WordProgress, WordSource } from "@/lib/db";

/**
 * Agenda das revisões (FSRS). As etapas de minutos ficam desligadas: quem erra vê a palavra de novo
 * na mesma sessão, e o FSRS só decide o intervalo em dias.
 */
const scheduler = fsrs({ request_retention: 0.9, enable_fuzz: true, enable_short_term: false, maximum_interval: 365 });

/** Intervalo a partir do qual a palavra conta como dominada. */
export const MASTERED_DAYS = 21;

export type Outcome = {
  correct: boolean;
  /** Precisou de dica ou de segunda tentativa. */
  helped?: boolean;
  /** Digitou a resposta, em vez de escolher entre alternativas. */
  typed?: boolean;
  /** Tempo até responder. */
  ms?: number;
};

export function gradeFor({ correct, helped = false, typed = false, ms = Infinity }: Outcome): Grade {
  if (!correct) return Rating.Again;
  if (helped) return Rating.Hard;
  // Lembrar e digitar depressa é sinal forte. Acertar uma alternativa depressa pode ser sorte.
  return typed && ms < 5000 ? Rating.Easy : Rating.Good;
}

/**
 * O FSRS conta os dias em UTC e marca a revisão para a mesma hora do estudo. Aqui o relógio local vai
 * escrito como UTC: estudar às 22h no Brasil não vira o dia, e da data marcada só fica o dia.
 */
const toClock = (at: number) => new Date(at - new Date(at).getTimezoneOffset() * 60_000);

export function newProgress(id: number, level: Level | 0, source: WordSource, at: number): WordProgress {
  const card = createEmptyCard(toClock(at));
  return { id, level, card, due: dayKey(at), correct: 0, wrong: 0, seen: [], addedAt: at, lastAt: 0, source };
}

const SEEN_LIMIT = 6;

export function review(progress: WordProgress, outcome: Outcome, at: number, sentenceId?: number): WordProgress {
  // Um relógio que volta, como numa viagem de fuso, daria um intervalo negativo, que o FSRS recusa.
  const clock = new Date(Math.max(toClock(at).getTime(), progress.card.last_review?.getTime() ?? 0));
  const { card } = scheduler.next(progress.card, clock, gradeFor(outcome));
  const seen = sentenceId === undefined ? progress.seen : [sentenceId, ...progress.seen.filter((id) => id !== sentenceId)].slice(0, SEEN_LIMIT);
  return {
    ...progress,
    card,
    due: card.due.toISOString().slice(0, 10),
    correct: progress.correct + (outcome.correct ? 1 : 0),
    wrong: progress.wrong + (outcome.correct ? 0 : 1),
    seen,
    lastAt: at,
  };
}

/**
 * Chance de lembrar a palavra hoje, de 0 a 1. No dia da resposta o FSRS daria 100% até para quem errou, então vale
 * a chance do dia seguinte.
 */
export function recallOf({ card, lastAt }: WordProgress, today: string) {
  const last = card.last_review;
  if (!lastAt || !last) return 0;
  const days = Math.max(1, daysBetween(last.toISOString().slice(0, 10), today));
  return scheduler.get_retrievability(card, new Date(last.getTime() + days * 86_400_000), false);
}

/** Traz a revisão para hoje sem mexer na memória estimada da palavra. */
export function bringForward(progress: WordProgress, at: number): WordProgress {
  const today = dayKey(at);
  if (progress.due <= today) return progress;
  const card: Card = { ...progress.card, due: toClock(at) };
  return { ...progress, card, due: today };
}

export type WordStage = "nova" | "aprendendo" | "dominada";

export function stageOf(progress: WordProgress): WordStage {
  if (progress.card.state === State.New) return "nova";
  return progress.card.scheduled_days >= MASTERED_DAYS ? "dominada" : "aprendendo";
}
