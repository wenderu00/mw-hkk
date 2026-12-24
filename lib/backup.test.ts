import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import { exportBackup, readBackup, resetProgress, restoreBackup } from "@/lib/backup";
import type { Word } from "@/lib/data/types";
import { db } from "@/lib/db";
import { DEFAULT_SETTINGS, readSettings, saveSettings } from "@/lib/settings";
import { recordAnswer } from "@/lib/stats";

const word: Word = { i: 42, k: "水", r: "みず", g: "água", p: "n", l: 5 };
const now = new Date(2026, 11, 23, 10).getTime();
const study = (at: number) => recordAnswer({ word, outcome: { correct: true }, points: 4, tracked: true, source: "cloze", at });

/** Backup de verdade, com uma alteração feita à mão. */
async function edited(change: (file: { version: number; tables: Record<string, Record<string, unknown>[]> }) => void) {
  const file = JSON.parse(await exportBackup());
  change(file);
  return JSON.stringify(file);
}

beforeEach(() => Promise.all(db.tables.map((table) => table.clear())));

describe("backup", () => {
  it("volta igual e a palavra continua podendo ser revisada", async () => {
    await saveSettings({ levels: [4], dailyGoal: 50 });
    await study(now);
    const before = await db.words.get(42);
    const text = await exportBackup();
    await Promise.all(db.tables.map((table) => table.clear()));

    const backup = readBackup(text);
    expect(backup.words).toBe(1);
    expect(await db.words.count()).toBe(0);
    await restoreBackup(backup);
    expect(await db.words.get(42)).toEqual(before);
    expect(await readSettings()).toMatchObject({ levels: [4], dailyGoal: 50 });
    await study(new Date(`${before!.due}T10:00`).getTime());
    expect((await db.words.get(42))!.correct).toBe(2);
  });

  it("recusa outros arquivos", () => {
    expect(() => readBackup("oi")).toThrow("não é um backup válido");
    for (const text of ['{"app":"outro"}', "null", "[]", '{"app":"mw-hkk","version":2}']) expect(() => readBackup(text)).toThrow("não é um backup deste app");
  });

  it("recusa uma palavra que quebraria a revisão, e o backup de uma versão mais nova", async () => {
    await study(now);
    const broken = [{ card: {} }, { card: null }, { due: null }, { id: "42" }, { card: { ...(await db.words.get(42))!.card, stability: null } }];
    for (const change of broken) {
      const text = await edited((file) => Object.assign(file.tables.words![0]!, change));
      expect(() => readBackup(text), JSON.stringify(change)).toThrow("incompleto ou foi alterado");
    }
    const noTexts = await edited((file) => delete file.tables.texts);
    expect(() => readBackup(noTexts)).toThrow("incompleto ou foi alterado");
    const newer = await edited((file) => (file.version = 3));
    expect(() => readBackup(newer)).toThrow("versão mais nova");
  });

  it("completa o que falta sem quebrar e lê a data da versão 1", async () => {
    await study(now);
    const text = await edited((file) => {
      file.version = 1;
      const [row] = file.tables.words!;
      delete row!.seen;
      delete row!.wrong;
      row!.due = new Date(2026, 11, 25).getTime();
      delete file.tables.days![0]!.kana;
    });
    await restoreBackup(readBackup(text));
    expect(await db.words.get(42)).toMatchObject({ seen: [], wrong: 0, correct: 1, due: "2026-12-25" });
    expect((await db.days.toArray())[0]).toMatchObject({ reviews: 1, kana: 0 });
  });

  it("um ajuste estranho dá lugar ao padrão", async () => {
    await db.kv.put({ key: "settings", value: { levels: null, dailyGoal: "50", newPerDay: 5, guide: "braille", furigana: "nunca", keyboard: false, sessionSize: NaN, outro: 1 } });
    expect(await readSettings()).toEqual({ ...DEFAULT_SETTINGS, newPerDay: 5, furigana: "nunca", keyboard: false });
    await db.kv.put({ key: "settings", value: { levels: [] } });
    expect((await readSettings()).levels).toEqual([5]);
    await db.kv.put({ key: "settings", value: "quebrado" });
    expect(await readSettings()).toEqual(DEFAULT_SETTINGS);
  });

  it("a escolha antiga de ver traduções em inglês some dos ajustes", async () => {
    await db.kv.put({ key: "settings", value: { ...DEFAULT_SETTINGS, dailyGoal: 50, translation: "en" } });
    expect(await readSettings()).toEqual({ ...DEFAULT_SETTINGS, dailyGoal: 50 });
    await saveSettings({ newPerDay: 5 });
    expect((await db.kv.get("settings"))!.value).toEqual({ ...DEFAULT_SETTINGS, dailyGoal: 50, newPerDay: 5 });
  });

  it("apagar o progresso mantém os ajustes", async () => {
    await saveSettings({ dailyGoal: 50 });
    await study(now);
    await resetProgress();
    expect(await db.words.count()).toBe(0);
    expect((await readSettings()).dailyGoal).toBe(50);
  });
});
