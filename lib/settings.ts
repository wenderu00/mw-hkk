import { db } from "@/lib/db";
import { LEVELS, type Level } from "@/lib/data/types";

export type AnswerMode = "escolha" | "digitar";

export type Settings = {
  levels: Level[];
  /** Frases de cloze por dia. */
  dailyGoal: number;
  newPerDay: number;
  sessionSize: number;
  answerMode: AnswerMode;
  furigana: "sempre" | "depois" | "nunca";
  /** O que aparece da leitura no treino de digitação: o romaji, só o kana, ou nada nos trechos com kanji. */
  guide: "romaji" | "kana" | "nenhuma";
  /** Mostra o teclado com a próxima tecla no treino de digitação. */
  keyboard: boolean;
  /** Etapa de escolher o kanji depois de digitar a leitura. */
  kanjiStep: boolean;
};

export const DEFAULT_SETTINGS: Settings = {
  levels: [5],
  dailyGoal: 30,
  newPerDay: 10,
  sessionSize: 20,
  answerMode: "escolha",
  furigana: "depois",
  guide: "romaji",
  keyboard: true,
  kanjiStep: true,
};

const CHOICES: { [K in keyof Settings]?: readonly Settings[K][] } = {
  answerMode: ["escolha", "digitar"],
  furigana: ["sempre", "depois", "nunca"],
  guide: ["romaji", "kana", "nenhuma"],
};

function isValid(key: keyof Settings, value: unknown) {
  if (key === "levels") return Array.isArray(value) && value.length > 0 && value.every((level) => LEVELS.includes(level));
  const choices: readonly unknown[] | undefined = CHOICES[key];
  if (choices) return choices.includes(value);
  return typeof value === typeof DEFAULT_SETTINGS[key] && !(typeof value === "number" && !(value >= 0));
}

const KEY = "settings";

/** Um valor estranho, vindo de um backup editado ou de outra versão, dá lugar ao padrão. */
export async function readSettings(): Promise<Settings> {
  const saved = ((await db.kv.get(KEY))?.value ?? {}) as Record<string, unknown>;
  const keys = Object.keys(DEFAULT_SETTINGS) as (keyof Settings)[];
  return Object.fromEntries(keys.map((key) => [key, isValid(key, saved[key]) ? saved[key] : DEFAULT_SETTINGS[key]])) as Settings;
}

export function saveSettings(change: Partial<Settings>) {
  return db.transaction("rw", db.kv, async () => {
    await db.kv.put({ key: KEY, value: { ...(await readSettings()), ...change } });
  });
}
