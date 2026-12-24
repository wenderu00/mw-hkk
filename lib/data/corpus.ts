import type { Level, LevelData, LevelItem, Sentence, Word, WordUses } from "@/lib/data/types";

/** Nível carregado, com as frases indexadas por ID. */
export type LevelCorpus = {
  level: Level;
  items: LevelItem[];
  sentences: Map<number, Sentence>;
};

export type Dictionary = Map<number, Word>;

const cache = new Map<string, Promise<unknown>>();

function once<T>(key: string, load: () => Promise<T>): Promise<T> {
  const hit = cache.get(key) as Promise<T> | undefined;
  if (hit) return hit;
  const promise = load().catch((error) => {
    // Uma falha de rede não pode ficar guardada: a próxima tentativa baixa de novo.
    cache.delete(key);
    throw error;
  });
  cache.set(key, promise);
  return promise;
}

async function getJson<T>(path: string): Promise<T> {
  // A mensagem do navegador vem em inglês e não diz o que fazer.
  const response = await fetch(path).catch((cause: unknown) => {
    throw new Error("Confira a conexão com a internet e tente de novo.", { cause });
  });
  if (!response.ok) throw new Error(`Não foi possível carregar ${path} (${response.status})`);
  return response.json() as Promise<T>;
}

export function loadDictionary(): Promise<Dictionary> {
  return once("words", async () => {
    const { words } = await getJson<{ words: Word[] }>("/data/words.json");
    return new Map(words.map((word) => [word.i, word]));
  });
}

export const loadUses = () => once("coverage", async () => (await getJson<{ uses: WordUses }>("/data/coverage.json")).uses);

export function loadLevel(level: Level): Promise<LevelCorpus> {
  return once(`n${level}`, async () => {
    const data = await getJson<LevelData>(`/data/n${level}.json`);
    return { level, items: data.items, sentences: new Map(data.sentences.map((sentence) => [sentence.id, sentence])) };
  });
}

export async function loadLevels(levels: readonly Level[]) {
  return Promise.all(levels.map(loadLevel));
}
