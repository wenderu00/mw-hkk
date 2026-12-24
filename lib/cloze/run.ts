import type { ClozeCard } from "@/lib/cloze/session";
import type { Verdict } from "@/lib/cloze/answer";

/** Uma carta na fila. A repetição de um erro não muda a agenda de novo. */
export type QueuedCard = ClozeCard & { repeat: boolean; turn: number };

export type Answer = {
  given: string;
  correct: boolean;
  helped: boolean;
  points: number;
};

export type Result = { card: ClozeCard; correct: boolean };

export type Run = {
  queue: QueuedCard[];
  position: number;
  answer?: Answer;
  /** Quantas dicas foram abertas nesta carta. */
  hints: number;
  /** A palavra estava certa em outra forma: vale mais uma tentativa. */
  retry: boolean;
  combo: number;
  bestCombo: number;
  points: number;
  /** Primeira resposta de cada carta. */
  results: Result[];
};

export type RunAction =
  | { type: "hint" }
  | { type: "retry" }
  | { type: "answer"; given: string; verdict: Verdict; points: number; requeue: boolean }
  | { type: "next" };

/** Quantas cartas passam antes de um erro voltar. */
const REPEAT_AFTER = 4;

export const startRun = (cards: readonly ClozeCard[]): Run => ({
  queue: cards.map((card, turn) => ({ ...card, repeat: false, turn })),
  position: 0,
  hints: 0,
  retry: false,
  combo: 0,
  bestCombo: 0,
  points: 0,
  results: [],
});

export const isFinished = (run: Run) => run.position >= run.queue.length;

export function runReducer(run: Run, action: RunAction): Run {
  const card = run.queue[run.position];
  if (!card) return run;

  switch (action.type) {
    case "hint":
      return run.answer ? run : { ...run, hints: run.hints + 1 };
    case "retry":
      return run.answer ? run : { ...run, retry: true };
    case "answer": {
      if (run.answer) return run;
      const correct = action.verdict === "certa";
      const combo = correct ? run.combo + 1 : 0;
      const queue = [...run.queue];
      if (!correct && action.requeue) {
        // Em outra ordem, quem guardou só a posição da resposta erra de novo.
        const again = { ...card, choices: [...card.choices].reverse(), repeat: true, turn: queue.length };
        queue.splice(Math.min(run.position + 1 + REPEAT_AFTER, queue.length), 0, again);
      }
      return {
        ...run,
        queue,
        answer: { given: action.given, correct, helped: run.hints > 0 || run.retry, points: action.points },
        combo,
        bestCombo: Math.max(run.bestCombo, combo),
        points: run.points + action.points,
        results: card.repeat ? run.results : [...run.results, { card, correct }],
      };
    }
    case "next":
      return run.answer ? { ...run, position: run.position + 1, answer: undefined, hints: 0, retry: false } : run;
  }
}
