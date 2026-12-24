import type { Card } from "ts-fsrs";
import { dayKey } from "@/lib/dates";
import { db, type WordProgress } from "@/lib/db";

const FORMAT = "mw-hkk";
/** A versão 1 guardava o dia da revisão como horário. */
const VERSION = 2;
const TABLES = ["words", "days", "rounds", "kana", "texts", "kv"] as const;
type TableName = (typeof TABLES)[number];

type Row = Record<string, unknown>;
type Tables = Record<TableName, unknown[]>;

/** Backup lido e conferido, pronto para entrar no banco. */
export type Backup = { exportedAt: string; tables: Tables; words: number };

export async function exportBackup(): Promise<string> {
  const rows = await Promise.all(TABLES.map((name) => db.table(name).toArray()));
  const tables = Object.fromEntries(TABLES.map((name, index) => [name, rows[index]]));
  return JSON.stringify({ app: FORMAT, version: VERSION, exportedAt: new Date().toISOString(), tables });
}

const isRow = (value: unknown): value is Row => typeof value === "object" && value !== null && !Array.isArray(value);
const isDay = (value: unknown): value is string => typeof value === "string" && /^\d{4}-\d\d-\d\d$/.test(value);
const isDate = (value: unknown) => typeof value === "string" && !Number.isNaN(Date.parse(value));

/** Completa com zero os números que faltam. */
const withNumbers = (row: Row, keys: string[]) => ({ ...row, ...Object.fromEntries(keys.map((key) => [key, Number.isFinite(row[key]) ? row[key] : 0])) });

const CARD_NUMBERS = ["stability", "difficulty", "elapsed_days", "scheduled_days", "reps", "lapses", "learning_steps", "state"] satisfies (keyof Card)[];

/** JSON guarda datas como texto: o FSRS precisa delas como Date. */
function readWord(row: Row): WordProgress | undefined {
  const { card } = row;
  const due = typeof row.due === "number" ? dayKey(row.due) : row.due;
  const usable =
    Number.isInteger(row.id) &&
    isDay(due) &&
    isRow(card) &&
    CARD_NUMBERS.every((key) => Number.isFinite(card[key])) &&
    isDate(card.due) &&
    (!card.last_review || isDate(card.last_review));
  if (!usable) return undefined;
  const dates = { due: new Date(card.due as string), last_review: card.last_review ? new Date(card.last_review as string) : undefined };
  return {
    source: "manual",
    ...withNumbers(row, ["level", "correct", "wrong", "addedAt", "lastAt"]),
    due,
    card: { ...card, ...dates },
    seen: Array.isArray(row.seen) ? row.seen : [],
  } as unknown as WordProgress;
}

/** Cada leitor devolve a linha pronta, ou undefined quando falta algo sem o qual ela não funciona. */
const READERS: Record<TableName, (row: Row) => object | undefined> = {
  words: readWord,
  days: (row) => (isDay(row.date) ? withNumbers(row, ["reviews", "correct", "newWords", "points", "kana", "typingMs"]) : undefined),
  rounds: (row) => (Number.isFinite(row.at) && typeof row.lesson === "string" ? withNumbers(row, ["kana", "ms", "hits", "misses"]) : undefined),
  kana: (row) => (typeof row.kana === "string" ? withNumbers(row, ["hits", "misses", "ms"]) : undefined),
  texts: (row) => {
    const fits = (item: unknown) => isRow(item) && typeof item.jp === "string" && Array.isArray(item.t) && Array.isArray(item.targets);
    return Array.isArray(row.sentences) && row.sentences.every(fits) ? { title: "", createdAt: 0, ...row } : undefined;
  },
  kv: (row) => (typeof row.key === "string" ? row : undefined),
};

/** Lê e confere o arquivo sem tocar nos dados. */
export function readBackup(text: string): Backup {
  let file: unknown;
  try {
    file = JSON.parse(text);
  } catch {
    throw new Error("O arquivo não é um backup válido.");
  }
  if (!isRow(file) || file.app !== FORMAT || typeof file.version !== "number" || !isRow(file.tables)) {
    throw new Error("O arquivo não é um backup deste app.");
  }
  if (file.version > VERSION) throw new Error("O backup é de uma versão mais nova do app. Recarregue a página e tente de novo.");

  const saved = file.tables;
  const read = (name: TableName) => {
    const rows = saved[name];
    const ready = Array.isArray(rows) ? rows.map((row) => (isRow(row) ? READERS[name](row) : undefined)) : [undefined];
    if (ready.includes(undefined)) throw new Error("O arquivo está incompleto ou foi alterado.");
    return ready;
  };
  const tables = Object.fromEntries(TABLES.map((name) => [name, read(name)])) as Tables;
  return { exportedAt: String(file.exportedAt ?? ""), tables, words: tables.words.length };
}

/** Troca todos os dados pelos do backup. Se algo falha no meio, nada muda. */
export const restoreBackup = ({ tables }: Backup) =>
  db.transaction("rw", db.tables, async () => {
    for (const name of TABLES) {
      await db.table(name).clear();
      await db.table(name).bulkPut(tables[name]);
    }
  });

/** Apaga o progresso e mantém os ajustes. */
export const resetProgress = () =>
  db.transaction("rw", [db.words, db.days, db.rounds, db.kana, db.kv], async () => {
    await Promise.all([db.words.clear(), db.days.clear(), db.rounds.clear(), db.kana.clear()]);
    await db.kv.where("key").startsWith("recorde").delete();
  });
