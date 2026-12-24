import type { Dictionary, LevelCorpus } from "@/lib/data/corpus";
import type { Level, Sentence, Token, Word } from "@/lib/data/types";
import { displayForm, isParticle, meaningsOf, posGroup } from "@/lib/data/words";
import type { CustomText, WordProgress } from "@/lib/db";
import { conjugations, FORMS, formOf, type Form } from "@/lib/grammar/conjugate";
import { acceptedAnswers } from "@/lib/cloze/answer";
import { hasKanji, normalizeAnswer } from "@/lib/kana";
import { pick, sample, shuffle, type Rng } from "@/lib/random";

/** Frase como a sessão precisa dela: do corpus ou de um texto importado, que pode não ter tradução. */
export type ClozeSentence = Pick<Sentence, "jp" | "t"> & { id?: number; pt?: string };

export type ClozeCard = {
  key: string;
  word: Word;
  sentence: ClozeSentence;
  /** Posição da lacuna em sentence.t. */
  target: number;
  choices: string[];
  /** Primeira vez que a palavra aparece para a pessoa. */
  isNew: boolean;
  /** A resposta muda a agenda de revisão da palavra. */
  tracked: boolean;
  /** Pedido extra: "食べる → passado educado". */
  ask?: { base: string; form: string };
};

const CHOICES = 4;

// ---------------------------------------------------------------- frases por palavra

type Place = [sentenceId: number, token: number];

/** Frases de uma palavra. Palavras fora das listas são achadas varrendo os níveis carregados. */
export function placesOf(wordId: number, corpora: readonly LevelCorpus[]): { sentence: Sentence; target: number }[] {
  for (const corpus of corpora) {
    const item = corpus.items.find((candidate) => candidate.w === wordId);
    if (item) return resolve(item.s, corpus);
  }
  for (const corpus of corpora) {
    const places: Place[] = [];
    for (const sentence of corpus.sentences.values()) {
      const at = sentence.t.findIndex((token) => token[2] === wordId);
      if (at !== -1) places.push([sentence.id, at]);
      if (places.length >= 4) break;
    }
    if (places.length) return resolve(places, corpus);
  }
  return [];
}

function resolve(places: readonly Place[], corpus: LevelCorpus) {
  return places.flatMap(([id, target]) => {
    const sentence = corpus.sentences.get(id);
    return sentence ? [{ sentence, target }] : [];
  });
}

/** A frase vista há mais tempo, ou uma ainda não vista. */
function freshest<T extends { sentence: { id: number } }>(places: readonly T[], seen: readonly number[]): T | undefined {
  const age = (place: T) => {
    const at = seen.indexOf(place.sentence.id);
    return at === -1 ? Infinity : at;
  };
  return places.reduce<T | undefined>((best, place) => (!best || age(place) > age(best) ? place : best), undefined);
}

// ---------------------------------------------------------------- alternativas

type PoolEntry = { surface: string; word: Word; group: string; meanings: string[] };
const pools = new WeakMap<LevelCorpus, PoolEntry[]>();

function poolOf(corpus: LevelCorpus, dictionary: Dictionary) {
  const hit = pools.get(corpus);
  if (hit) return hit;
  const pool: PoolEntry[] = [];
  for (const item of corpus.items) {
    const word = dictionary.get(item.w);
    if (!word) continue;
    for (const { sentence, target } of resolve(item.s.slice(0, 2), corpus)) {
      pool.push({ surface: sentence.t[target]![0], word, group: posGroup(word), meanings: meaningsOf(word) });
    }
  }
  pools.set(corpus, pool);
  return pool;
}

/** Três alternativas da mesma classe e, quando dá, com a mesma terminação da resposta. */
export function choicesFor(token: Token, word: Word, corpus: LevelCorpus, dictionary: Dictionary, rng: Rng) {
  const answer = token[0];
  const accepted = new Set(acceptedAnswers(token, word));
  const meanings = new Set(meaningsOf(word));
  const group = posGroup(word);
  const likeness = (entry: PoolEntry) => {
    let score = rng();
    if (entry.group === group) score += 3;
    if (entry.surface.at(-1) === answer.at(-1)) score += 1.5;
    if (entry.surface.slice(-2) === answer.slice(-2)) score += 1;
    score -= Math.abs(entry.surface.length - answer.length) * 0.4;
    return score;
  };
  const used = new Set([normalizeAnswer(answer)]);
  const out: string[] = [];
  const ranked = sample(poolOf(corpus, dictionary), 160, rng)
    .map((entry) => ({ entry, score: likeness(entry) }))
    .sort((a, b) => b.score - a.score);
  for (const { entry } of ranked) {
    const key = normalizeAnswer(entry.surface);
    // Um sinônimo caberia na frase, então fica fora.
    if (entry.word.i === word.i || accepted.has(key) || used.has(key) || entry.meanings.some((meaning) => meanings.has(meaning))) continue;
    used.add(key);
    out.push(entry.surface);
    if (out.length === CHOICES - 1) break;
  }
  return shuffle([answer, ...out], rng);
}

// ---------------------------------------------------------------- revisão

export type ReviewInput = {
  progress: readonly WordProgress[];
  /** Níveis carregados: os escolhidos e os das palavras em revisão. */
  corpora: readonly LevelCorpus[];
  /** Níveis escolhidos. Palavras novas saem só deles. */
  levels: readonly Level[];
  dictionary: Dictionary;
  /** Dia de hoje, no formato AAAA-MM-DD. */
  today: string;
  size: number;
  /** Palavras novas que ainda cabem hoje. */
  newLeft: number;
  rng?: Rng;
};

/** Quantas revisões e palavras novas entram: as novas têm pelo menos um quarto da sessão. */
export function splitSession(size: number, due: number, fresh: number) {
  const news = Math.min(fresh, Math.max(Math.ceil(size / 4), size - due));
  return { reviews: Math.min(due, size - news), news };
}

const chosen = (corpora: readonly LevelCorpus[], levels: readonly Level[]) => corpora.filter((corpus) => levels.includes(corpus.level));

/** Palavras ainda não vistas dos níveis escolhidos, das mais comuns para as mais raras. */
export function freshWords({ progress, corpora, levels, dictionary }: Pick<ReviewInput, "progress" | "corpora" | "levels" | "dictionary">) {
  const known = new Set(progress.map((item) => item.id));
  return chosen(corpora, levels).flatMap((corpus) => corpus.items.map((item) => item.w).filter((id) => !known.has(id) && dictionary.has(id)));
}

export function buildReview({ progress, corpora, levels, dictionary, today, size, newLeft, rng = Math.random }: ReviewInput): ClozeCard[] {
  const known = new Map(progress.map((item) => [item.id, item]));
  const due = progress.filter((item) => item.due <= today && dictionary.has(item.id)).sort((a, b) => a.due.localeCompare(b.due));

  const fresh = freshWords({ progress, corpora, levels, dictionary }).slice(0, newLeft);
  const { reviews, news } = splitSession(size, due.length, fresh.length);
  const make = (id: number, isNew: boolean) => wordCard(id, { seen: known.get(id)?.seen ?? [], isNew, tracked: true }, corpora, dictionary, rng);

  const old = shuffle(due.slice(0, reviews), rng).flatMap((item) => make(item.id, item.lastAt === 0) ?? []);
  const novel = fresh.slice(0, news).flatMap((id) => make(id, true) ?? []);
  return interleave(old, novel);
}

/**
 * Uma palavra adicionada à mão ou por um texto importado pode não ter frase nos níveis carregados. Ela vira um
 * cartão de vocabulário, só com o significado: sem cartão, ficaria pendente para sempre.
 */
function wordAlone(word: Word): ClozeSentence {
  const form = displayForm(word);
  return { jp: form, pt: word.g, t: [[form, hasKanji(form) ? word.r : "", word.i]] };
}

function wordCard(
  id: number,
  { seen, isNew, tracked }: { seen: readonly number[]; isNew: boolean; tracked: boolean },
  corpora: readonly LevelCorpus[],
  dictionary: Dictionary,
  rng: Rng,
): ClozeCard | undefined {
  const word = dictionary.get(id);
  const corpus = corpora.find((candidate) => candidate.level === word?.l) ?? corpora[0];
  if (!word || !corpus) return undefined;
  const place = freshest(placesOf(id, corpora), seen) ?? { sentence: wordAlone(word), target: 0 };
  return {
    key: `${id}-${place.sentence.id ?? "palavra"}`,
    word,
    sentence: place.sentence,
    target: place.target,
    choices: choicesFor(place.sentence.t[place.target]!, word, corpus, dictionary, rng),
    isNew,
    tracked,
  };
}

/** Quantas palavras estudadas bastam para o modo contra o relógio usar só elas. */
const ENOUGH_KNOWN = 20;

/**
 * Contra o relógio: palavras já estudadas ou, no começo, as mais comuns do nível. As comuns também completam
 * uma lista curta de estudadas, para a rodada não acabar antes do tempo. Não mexe na agenda.
 */
export function buildSprint({ progress, corpora, levels, dictionary, size, rng = Math.random }: Omit<ReviewInput, "today" | "newLeft">): ClozeCard[] {
  const studied = progress.filter((item) => item.lastAt > 0).map((item) => item.id);
  const known = studied.length >= ENOUGH_KNOWN ? sample(studied, size, rng) : [];
  const common = chosen(corpora, levels).flatMap((corpus) => corpus.items.slice(0, size).map((item) => item.w));
  const rest = sample(common.filter((id) => !known.includes(id)), size - known.length, rng);
  const seen = new Map(progress.map((item) => [item.id, item.seen]));
  return [...known, ...rest].flatMap((id) => wordCard(id, { seen: seen.get(id) ?? [], isNew: false, tracked: false }, corpora, dictionary, rng) ?? []);
}

/** Espalha as novas entre as revisões. */
export function interleave<T>(base: readonly T[], extra: readonly T[]): T[] {
  if (!base.length || !extra.length) return [...base, ...extra];
  const out: T[] = [];
  const every = (base.length + extra.length) / extra.length;
  let used = 0;
  for (let i = 0; i < base.length + extra.length; i++) {
    if (used < extra.length && i >= Math.floor(used * every)) out.push(extra[used++]!);
    else out.push(base[i - used]!);
  }
  return out;
}

// ---------------------------------------------------------------- partículas

const PARTICLES = ["は", "が", "を", "に", "で", "へ", "と", "も", "の", "から", "まで", "より", "や"];

/** Trocas que muitas vezes também estariam certas: não aparecem como alternativa errada. */
const INTERCHANGEABLE: Record<string, string> = {
  は: "がもを", が: "はもの", を: "はもが", も: "はがを", に: "へとは", へ: "にはまで", と: "やに", や: "ともか", の: "が", から: "よりで", より: "から", まで: "にへ", で: "はもから",
};

export function buildParticles({ corpora, dictionary, size, rng = Math.random }: Pick<ReviewInput, "corpora" | "dictionary" | "size" | "rng">): ClozeCard[] {
  const cards: ClozeCard[] = [];
  const perParticle = new Map<string, number>();
  // Sem limite, は e を tomariam a sessão inteira.
  const limit = Math.max(2, Math.ceil(size / 6));
  for (const sentence of shuffle(corpora.flatMap((corpus) => [...corpus.sentences.values()]), rng)) {
    const spots = sentence.t.flatMap((token, target) => {
      const word = token[2] ? dictionary.get(token[2]) : undefined;
      const fits = word && isParticle(word) && PARTICLES.includes(token[0]) && target > 0 && (perParticle.get(token[0]) ?? 0) < limit;
      return fits ? [{ target, word }] : [];
    });
    const spot = pick(spots, rng);
    if (!spot) continue;
    const answer = sentence.t[spot.target]![0];
    const wrong = PARTICLES.filter((other) => other !== answer && !(INTERCHANGEABLE[answer] ?? "").includes(other));
    perParticle.set(answer, (perParticle.get(answer) ?? 0) + 1);
    cards.push({
      key: `p-${sentence.id}`,
      word: spot.word,
      sentence,
      target: spot.target,
      choices: shuffle([answer, ...sample(wrong, CHOICES - 1, rng)], rng),
      isNew: false,
      tracked: false,
    });
    if (cards.length >= size) break;
  }
  return shuffle(cards, rng);
}

// ---------------------------------------------------------------- conjugação

export function buildConjugation({ corpora, dictionary, size, rng = Math.random }: Pick<ReviewInput, "corpora" | "dictionary" | "size" | "rng">): ClozeCard[] {
  const cards: ClozeCard[] = [];
  const perForm = new Map<Form, number>();
  const limit = Math.max(2, Math.ceil(size / 4));
  for (const sentence of shuffle(corpora.flatMap((corpus) => [...corpus.sentences.values()]), rng)) {
    for (const [target, token] of sentence.t.entries()) {
      const word = token[2] ? dictionary.get(token[2]) : undefined;
      const match = word && formOf(word, token[0]);
      if (!word || !match || (perForm.get(match.form) ?? 0) >= limit) continue;
      const all = Object.entries(conjugations(word, match.script) ?? {}) as [Form, string][];
      const wrong = all.filter(([, text]) => text !== token[0]).map(([, text]) => text);
      // 食べられる é potencial e passiva: só a frase diz qual, então o pedido cita as duas.
      const names = all.filter(([, text]) => text === token[0]).map(([form]) => FORMS[form]);
      perForm.set(match.form, (perForm.get(match.form) ?? 0) + 1);
      cards.push({
        key: `c-${sentence.id}-${target}`,
        word,
        sentence,
        target,
        choices: shuffle([token[0], ...sample([...new Set(wrong)], CHOICES - 1, rng)], rng),
        isNew: false,
        tracked: false,
        ask: { base: hasKanji(token[0]) ? word.k : word.r, form: names.join(" ou ") },
      });
      break;
    }
    if (cards.length >= size) break;
  }
  return cards;
}

// ---------------------------------------------------------------- textos importados

export function buildFromText(text: CustomText, corpora: readonly LevelCorpus[], dictionary: Dictionary, rng: Rng = Math.random): ClozeCard[] {
  return text.sentences.flatMap((sentence, index) => {
    const target = pick(sentence.targets, rng);
    const token = target === undefined ? undefined : sentence.t[target];
    const word = token?.[2] ? dictionary.get(token[2]) : undefined;
    if (target === undefined || !token || !word) return [];
    const corpus = corpora.find((candidate) => candidate.level === word.l) ?? corpora[0];
    return [
      {
        key: `t-${text.id}-${index}-${target}`,
        word,
        sentence: { jp: sentence.jp, pt: sentence.tr || undefined, t: sentence.t },
        target,
        choices: corpus ? choicesFor(token, word, corpus, dictionary, rng) : [token[0]],
        isNew: false,
        tracked: true,
      },
    ];
  });
}
