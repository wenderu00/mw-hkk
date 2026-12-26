import type { Token } from "@/lib/data/types";
import type { TypingRound } from "@/lib/db";
import { normalizeAnswer } from "@/lib/kana";
import type { KanaTally } from "@/lib/stats";
import { kanaOf, writtenOf, type TypingPrompt } from "@/lib/typing/lessons";
import { createTyping, guideFor, plainKey, press, spellingsAt, syllablesOf, targetOf, type Spellings, type TypingState } from "@/lib/typing/romaji";

/**
 * Andamento de uma rodada de digitação. O redutor é puro: o relógio chega em `at`, em milissegundos,
 * junto com cada ação.
 */
export type RoundPhase =
  | "digitando"
  /** Escolha do kanji depois da leitura. */
  | "kanji"
  | "fim";

export type RoundOptions = {
  /** A leitura fica escondida: errar a tecla é sinal de que a palavra não está firme. */
  recall: boolean;
};

export type Round = RoundOptions & {
  prompts: readonly TypingPrompt[];
  position: number;
  phase: RoundPhase;
  typing: TypingState;
  hits: number;
  misses: number;
  /** Sílabas concluídas. */
  kana: number;
  /** Tempo digitando, sem contar pausas longas. */
  ms: number;
  lastAt?: number;
  /** Tempo na sílaba da vez. */
  unitMs: number;
  /** Posição de cada erro deste texto. Voltar uma sílaba não apaga os erros dela. */
  missed: readonly number[];
  /** A rodada antes da última sílaba concluída, para o Backspace. */
  previous?: Round;
  /** Tecla errada mais recente, para o aviso na tela. */
  wrongKey?: string;
  /** Como se digita a sílaba do último erro. Fica na tela até a sílaba seguinte a ela fechar: some rápido demais se sair junto com o erro. */
  correction?: Spellings & { key: string; open: boolean };
  wrongChoices: string[];
  /** Até que caractere a leitura foi mostrada, neste texto. */
  revealed: number;
  tally: KanaTally;
  /** Tropeços por palavra, para decidir quais voltam à revisão. */
  slips: Map<number, number>;
};

export type RoundAction =
  | { type: "key"; key: string; at: number }
  | { type: "erase"; at: number }
  | { type: "choose"; choice: string; at: number }
  | { type: "reveal" }
  | { type: "stop"; at: number };

/** Uma pausa maior que isto não conta como tempo de digitação. */
const IDLE_MS = 4000;
/** Tropeços que mandam a palavra de volta para a revisão. */
export const SLIPS_TO_REVIEW = 2;
/** Com menos sílabas que isto, a velocidade não diz nada. */
const RANKED_KANA = 20;

/** Tempo desde a última tecla, sem o excesso de uma pausa. */
export const spentSince = (last: number | undefined, at: number) => (last === undefined ? 0 : Math.min(at - last, IDLE_MS));

/** A rodada vale recorde e conclui a lição? */
export const isRanked = ({ kana, partial }: Pick<TypingRound, "kana" | "partial">) => !partial && kana >= RANKED_KANA;

const freshPrompt = (prompt: TypingPrompt) => ({
  typing: createTyping(prompt.kana),
  phase: "digitando" as const,
  unitMs: 0,
  missed: [],
  previous: undefined,
  wrongKey: undefined,
  wrongChoices: [],
  revealed: 0,
});

export function startRound(prompts: readonly TypingPrompt[], options: RoundOptions): Round {
  return { ...options, prompts, position: 0, hits: 0, misses: 0, kana: 0, ms: 0, tally: new Map(), slips: new Map(), ...freshPrompt(prompts[0]!) };
}

function tokenAt(prompt: TypingPrompt, index: number) {
  let end = 0;
  return prompt.tokens?.find((token) => index < (end += [...(token[1] || token[0])].length));
}

/** Palavra do dicionário na posição atual do texto. */
export const wordAt = (prompt: TypingPrompt, index: number) => tokenAt(prompt, index)?.[2] || undefined;

function withSlip(round: Round, id: number | undefined, amount: number) {
  if (!id) return round.slips;
  return new Map(round.slips).set(id, (round.slips.get(id) ?? 0) + amount);
}

function tick(round: Round, at: number): Round {
  const spent = spentSince(round.lastAt, at);
  return { ...round, ms: round.ms + spent, unitMs: round.unitMs + spent, lastAt: at };
}

/** Avança até `typing` e conta as sílabas que ficaram para trás. */
function conclude(round: Round, typing: TypingState): Round {
  const syllables = syllablesOf(round.prompts[round.position]!.kana);
  const closed = syllables.filter(({ end }) => end > round.typing.index && end <= typing.index);
  // Depois de "shi", しゃ está pela metade: a parte dela do tempo fica para quando ela fechar.
  const halfway = syllables.some(({ start, end }) => start < typing.index && typing.index < end);
  const share = round.unitMs / Math.max(1, closed.length + (halfway ? 1 : 0));
  const tally = new Map(round.tally);
  for (const { start, end, text } of closed) {
    const row = tally.get(text) ?? { hits: 0, misses: 0, ms: 0 };
    const misses = round.missed.filter((index) => index >= start && index < end).length;
    tally.set(text, { hits: row.hits + 1, misses: row.misses + misses, ms: row.ms + share });
  }
  const previous = { ...round, typing: { ...round.typing, buffer: "" }, hits: round.hits - round.typing.buffer.length };
  return { ...round, typing, kana: round.kana + closed.length, tally, unitMs: halfway ? share : 0, previous };
}

/**
 * A rodada com outra leitura aceita do trecho, como あす em 明日, quando a tecla só cabe nela. O que já foi digitado
 * precisa ser o começo das duas. A leitura de antes continua entre as aceitas.
 */
function followReading(round: Round, key: string): Round {
  const { prompts, position, typing } = round;
  if (press(typing, key).result !== "miss") return round;
  const prompt = prompts[position]!;
  const written = typing.chars.slice(0, typing.index).join("");
  const halfway = syllablesOf(prompt.kana).find(({ start, end }) => start < typing.index && typing.index < end);
  // O trecho da vez, o que o "n" pendente já alcançou e o que acabou de fechar: よ pode virar よる.
  for (const at of [typing.index, targetOf(typing), typing.index - 1]) {
    const token = tokenAt(prompt, at);
    if (token?.length !== 4) continue;
    const [text, current, id, others] = token;
    for (const reading of others) {
      const changed: Token = [text, reading, id, [current!, ...others.filter((other) => other !== reading)]];
      const tokens = prompt.tokens!.map((item) => (item === token ? changed : item));
      const kana = kanaOf(tokens);
      const retyped = { ...createTyping(kana, typing.index), buffer: typing.buffer };
      if (!kana.startsWith(written) || press(retyped, key).result !== "hit") continue;
      const switched = { ...round, typing: retyped, prompts: prompts.map((item) => (item === prompt ? { ...prompt, kana, tokens } : item)) };
      if (!halfway) return switched;
      // O "ji" que era metade de じゅ pode ser agora um じ inteiro.
      return { ...conclude({ ...switched, typing: { ...retyped, index: halfway.start } }, retyped), previous: round.previous };
    }
  }
  return round;
}

function finishPrompt(round: Round, at: number): Round {
  const prompt = round.prompts[round.position]!;
  if (round.phase === "digitando" && prompt.candidates) return { ...round, phase: "kanji" };
  const position = round.position + 1;
  const next = round.prompts[position];
  return next ? { ...round, ...freshPrompt(next), position, lastAt: at } : { ...round, phase: "fim", wrongKey: undefined };
}

export function roundReducer(round: Round, action: RoundAction): Round {
  const prompt = round.prompts[round.position];
  if (!prompt || round.phase === "fim") return round;

  switch (action.type) {
    case "stop":
      // Sem a pausa do fim, digitar rápido e largar no meio daria uma velocidade que não houve.
      return { ...(round.phase === "digitando" ? tick(round, action.at) : round), phase: "fim" };

    case "reveal": {
      if (round.phase !== "digitando") return round;
      const target = targetOf(round.typing);
      const unit = guideFor(round.typing).find(({ start, size }) => start + size > target)!;
      return { ...round, revealed: Math.max(round.revealed, unit.start + unit.size), slips: withSlip(round, wordAt(prompt, target), SLIPS_TO_REVIEW) };
    }

    case "choose": {
      if (round.phase !== "kanji") return round;
      if (action.choice === prompt.tokens?.[0]?.[0]) return finishPrompt(round, action.at);
      if (round.wrongChoices.includes(action.choice)) return round;
      return { ...round, wrongChoices: [...round.wrongChoices, action.choice], slips: withSlip(round, prompt.word?.i, SLIPS_TO_REVIEW) };
    }

    case "erase": {
      if (round.phase !== "digitando") return round;
      const now = tick(round, action.at);
      const { typing, previous } = round;
      // A tecla errada não entrou no texto: apagar, por hábito, só tira o aviso.
      if (round.wrongKey) return { ...now, wrongKey: undefined };
      if (typing.buffer) return { ...now, typing: { ...typing, buffer: typing.buffer.slice(0, -1) }, hits: round.hits - 1 };
      if (!previous) return round;
      return {
        ...now,
        prompts: previous.prompts,
        typing: previous.typing,
        hits: previous.hits,
        kana: previous.kana,
        tally: previous.tally,
        previous: previous.previous,
        unitMs: previous.unitMs + now.ms - previous.ms,
      };
    }

    case "key": {
      if (round.phase !== "digitando" || press(round.typing, action.key).result === "ignored") return round;
      const now = followReading(tick(round, action.at), action.key);
      const { state, result, passed } = press(now.typing, action.key);
      if (result === "miss") {
        const target = targetOf(round.typing, action.key);
        // Um trecho em kana já mostra a leitura: ali o erro é só de digitação.
        const recalled = round.recall && Boolean(tokenAt(prompt, target)?.[1]);
        return {
          ...now,
          misses: round.misses + 1,
          missed: [...round.missed, target],
          wrongKey: plainKey(action.key),
          // Com a leitura escondida, a correção entregaria a resposta.
          correction: recalled ? undefined : { key: plainKey(action.key), ...spellingsAt(now.typing, plainKey(action.key)), open: true },
          slips: recalled ? withSlip(round, wordAt(prompt, target), 1) : round.slips,
        };
      }
      const next = passed.reduce(conclude, now);
      const { correction } = round;
      const kept = !passed.length ? correction : correction?.open ? { ...correction, open: false } : undefined;
      const typed = { ...next, typing: state, hits: next.hits + 1, wrongKey: undefined, correction: kept };
      return state.done ? finishPrompt(typed, action.at) : typed;
    }
  }
}

/** Palavras que tropeçaram o bastante para voltar à revisão. */
export const wordsToReview = (round: Round) => [...round.slips].filter(([, count]) => count >= SLIPS_TO_REVIEW).map(([id]) => id);

// ---------------------------------------------------------------- modo com IME

export type ImeResult = Pick<Round, "kana" | "ms" | "hits" | "misses">;

/** Cada texto conta uma vez: as sílabas quando fica certo, os erros (`misses`) na primeira conferência. */
export const imeResult = (done: readonly TypingPrompt[], misses: readonly number[], ms: number): ImeResult => ({
  kana: done.reduce((sum, prompt) => sum + syllablesOf(prompt.kana).length, 0),
  hits: done.reduce((sum, prompt) => sum + [...normalizeAnswer(writtenOf(prompt))].length, 0),
  misses: misses.reduce((sum, count) => sum + count, 0),
  ms,
});

export type DiffPart = {
  text: string;
  ok: boolean;
  /** Digitado a mais: não está no texto esperado. */
  extra?: true;
};

/**
 * Compara o que foi digitado com o esperado, letra por letra. A pontuação não conta, como na conferência. Numa troca
 * de letra aparece só a certa.
 */
export function diffText(typed: string, expected: string): DiffPart[] {
  const a = [...typed.normalize("NFKC")].filter(normalizeAnswer);
  const b = [...expected];
  const same = (i: number, j: number) => normalizeAnswer(a[i]!) === normalizeAnswer(b[j]!);
  const table = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      table[i]![j] = same(i, j) ? table[i + 1]![j + 1]! + 1 : Math.max(table[i + 1]![j]!, table[i]![j + 1]!);
    }
  }

  const parts: DiffPart[] = [];
  const add = (part: DiffPart) => {
    const last = parts.at(-1);
    if (last?.ok === part.ok && last.extra === part.extra) last.text += part.text;
    else parts.push(part);
  };
  let extra = "";
  let missing = "";
  const flush = () => {
    if (missing) add({ text: missing, ok: false });
    else if (extra) add({ text: extra, ok: false, extra: true });
    extra = missing = "";
  };
  for (let i = 0, j = 0; i < a.length || j < b.length; ) {
    if (i < a.length && j < b.length && same(i, j)) {
      flush();
      add({ text: b[j]!, ok: true });
      i++;
      j++;
    } else if (i < a.length && (j === b.length || table[i + 1]![j]! >= table[i]![j + 1]!)) extra += a[i++];
    else if (normalizeAnswer(b[j]!)) missing += b[j++];
    else {
      flush();
      add({ text: b[j++]!, ok: true });
    }
  }
  flush();
  return parts;
}
