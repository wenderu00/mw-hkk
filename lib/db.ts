import Dexie, { type EntityTable } from "dexie";
import type { Card } from "ts-fsrs";
import type { Level, Token } from "@/lib/data/types";
import { dayKey } from "@/lib/dates";

/** De onde a palavra entrou nas revisões. */
export type WordSource = "cloze" | "digitacao" | "manual" | "texto";

/** Progresso de uma palavra. O ID é o do JMdict. */
export type WordProgress = {
  id: number;
  level: Level | 0;
  card: Card;
  /** Dia da revisão, no formato AAAA-MM-DD: vale o calendário de onde a pessoa está, em qualquer fuso. */
  due: string;
  correct: number;
  wrong: number;
  /** Frases mostradas por último, da mais nova para a mais antiga. */
  seen: number[];
  addedAt: number;
  /** Última resposta, ou 0 quando a palavra só foi adicionada. */
  lastAt: number;
  source: WordSource;
};

/** Totais de um dia, com a data local no formato AAAA-MM-DD. */
export type DayStats = {
  date: string;
  reviews: number;
  correct: number;
  newWords: number;
  points: number;
  kana: number;
  typingMs: number;
};

export type TypingRound = {
  id: number;
  at: number;
  lesson: string;
  title: string;
  kana: number;
  ms: number;
  hits: number;
  misses: number;
  /** A pessoa saiu antes do fim: não vale recorde nem conclui a lição. */
  partial?: true;
};

export type KanaStat = { kana: string; hits: number; misses: number; ms: number };

export type CustomSentence = { jp: string; tr: string; t: Token[]; targets: number[] };

export type CustomText = { id: number; title: string; createdAt: number; sentences: CustomSentence[] };

export type KeyValue = { key: string; value: unknown };

export class HkkDatabase extends Dexie {
  words!: EntityTable<WordProgress, "id">;
  days!: EntityTable<DayStats, "date">;
  rounds!: EntityTable<TypingRound, "id">;
  kana!: EntityTable<KanaStat, "kana">;
  texts!: EntityTable<CustomText, "id">;
  kv!: EntityTable<KeyValue, "key">;

  constructor(name = "mw-hkk") {
    super(name);
    this.version(1).stores({
      words: "id, due, level, lastAt",
      days: "date",
      rounds: "++id, at, lesson",
      kana: "kana",
      texts: "++id, createdAt",
      kv: "key",
    });
    // A versão 1 guardava o dia da revisão como horário.
    this.version(2)
      .stores({})
      .upgrade((tx) =>
        tx
          .table("words")
          .toCollection()
          .modify((word: { due: number | string }) => {
            word.due = dayKey(word.due as number);
          }),
      );
  }
}

export const db = new HkkDatabase();
