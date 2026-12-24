/** Gerador de 0 a 1, trocável nos testes por uma sequência fixa. */
export type Rng = () => number;

export function shuffle<T>(list: readonly T[], rng: Rng = Math.random): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

export const sample = <T,>(list: readonly T[], count: number, rng: Rng = Math.random) => shuffle(list, rng).slice(0, count);

export const pick = <T,>(list: readonly T[], rng: Rng = Math.random): T | undefined => list[Math.floor(rng() * list.length)];

/** Gerador com semente (mulberry32), para testes. */
export function seeded(seed: number): Rng {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
