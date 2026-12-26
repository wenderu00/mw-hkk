import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { audioPath, type AudioIndex } from "@/lib/audio";
import { LEVELS, type LevelData, type Word } from "@/lib/data/types";

const read = <T,>(name: string) => JSON.parse(readFileSync(`public/data/${name}.json`, "utf8")) as T;

describe("narração", () => {
  const index = read<AudioIndex>("audio");

  it("só cita frases e palavras que o app tem", () => {
    const sentences = new Set(LEVELS.flatMap((level) => read<LevelData>(`n${level}`).sentences.map(({ id }) => id)));
    const words = new Set(read<{ words: Word[] }>("words").words.map(({ i }) => i));
    expect(index.frases.filter((id) => !sentences.has(id))).toEqual([]);
    expect(index.palavras.filter((id) => !words.has(id))).toEqual([]);
  });

  it("cobre o N5 inteiro", () => {
    const { sentences, items } = read<LevelData>("n5");
    const [spokenSentences, spokenWords] = [new Set(index.frases), new Set(index.palavras)];
    expect(sentences.filter(({ id }) => !spokenSentences.has(id)).map(({ jp }) => jp)).toEqual([]);
    expect(items.filter(({ w }) => !spokenWords.has(w)).map(({ w }) => w)).toEqual([]);
  });

  it("a versão entra no endereço, para um áudio refeito não ficar preso no cache", () => {
    expect(audioPath("frases", 7, 2)).toBe("/audio/frases/7.mp3?v=2");
  });
});
