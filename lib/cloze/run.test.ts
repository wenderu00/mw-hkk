import { describe, expect, it } from "vitest";
import { isFinished, runReducer, startRun, type RunAction } from "@/lib/cloze/run";
import type { ClozeCard } from "@/lib/cloze/session";

const card = (i: number) => ({ key: String(i), word: { i }, choices: ["a", "b", "c", "d"] }) as unknown as ClozeCard;
const answer = (verdict: "certa" | "errada", requeue = true): RunAction => ({ type: "answer", given: "x", verdict, points: verdict === "certa" ? 4 : 0, requeue });
const play = (count: number, actions: RunAction[]) => actions.reduce(runReducer, startRun(Array.from({ length: count }, (_, i) => card(i))));

describe("andamento da sessão", () => {
  it("traz o erro de volta algumas cartas depois, sem contar duas vezes no resultado", () => {
    const run = play(6, [answer("errada")]);
    expect(run.queue.map((item) => item.key)).toEqual(["0", "1", "2", "3", "4", "0", "5"]);
    expect(run.queue[5]).toMatchObject({ repeat: true, choices: ["d", "c", "b", "a"] });
    expect(run.results).toHaveLength(1);
  });

  it("repete até acertar e então termina", () => {
    let run = play(1, [answer("errada"), { type: "next" }, answer("errada"), { type: "next" }]);
    expect(isFinished(run)).toBe(false);
    run = [answer("certa"), { type: "next" } as const].reduce(runReducer, run);
    expect(isFinished(run)).toBe(true);
    expect(run.results.map((result) => result.correct)).toEqual([false]);
  });

  it("ignora resposta repetida e zera dicas na carta seguinte", () => {
    const run = play(2, [{ type: "hint" }, answer("certa"), answer("certa"), { type: "hint" }]);
    expect(run).toMatchObject({ points: 4, combo: 1, hints: 1, answer: { helped: true } });
    expect(runReducer(run, { type: "next" })).toMatchObject({ position: 1, hints: 0, answer: undefined });
  });

  it("no modo contra o relógio, o erro não volta", () => {
    expect(play(3, [answer("errada", false)]).queue).toHaveLength(3);
  });
});
