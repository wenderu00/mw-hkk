import { hasKanji, isKana, toHiragana } from "@/lib/kana";

/**
 * Motor de digitação: recebe um texto em kana e valida cada tecla como um IME faria,
 * aceitando todas as grafias em romaji (shi/si, tsu/tu, ja/zya, n/nn, tte/xtute).
 * O estado é imutável, então cabe direto em um reducer do React.
 */

/** Grafias por sílaba. A primeira de cada lista é a sugerida na tela (Hepburn). */
export const TABLE: Record<string, string[]> = {
  あ: ["a"], い: ["i", "yi"], う: ["u", "wu", "whu"], え: ["e"], お: ["o"],
  か: ["ka", "ca"], き: ["ki"], く: ["ku", "cu", "qu"], け: ["ke"], こ: ["ko", "co"],
  さ: ["sa"], し: ["shi", "si", "ci"], す: ["su"], せ: ["se", "ce"], そ: ["so"],
  た: ["ta"], ち: ["chi", "ti"], つ: ["tsu", "tu"], て: ["te"], と: ["to"],
  な: ["na"], に: ["ni"], ぬ: ["nu"], ね: ["ne"], の: ["no"],
  は: ["ha"], ひ: ["hi"], ふ: ["fu", "hu"], へ: ["he"], ほ: ["ho"],
  ま: ["ma"], み: ["mi"], む: ["mu"], め: ["me"], も: ["mo"],
  や: ["ya"], ゆ: ["yu"], よ: ["yo"],
  ら: ["ra"], り: ["ri"], る: ["ru"], れ: ["re"], ろ: ["ro"],
  わ: ["wa"], ゐ: ["wyi"], ゑ: ["wye"], を: ["wo"],
  が: ["ga"], ぎ: ["gi"], ぐ: ["gu"], げ: ["ge"], ご: ["go"],
  ざ: ["za"], じ: ["ji", "zi"], ず: ["zu"], ぜ: ["ze"], ぞ: ["zo"],
  だ: ["da"], ぢ: ["di"], づ: ["du"], で: ["de"], ど: ["do"],
  ば: ["ba"], び: ["bi"], ぶ: ["bu"], べ: ["be"], ぼ: ["bo"],
  ぱ: ["pa"], ぴ: ["pi"], ぷ: ["pu"], ぺ: ["pe"], ぽ: ["po"],
  ゔ: ["vu"],
  ぁ: ["xa", "la"], ぃ: ["xi", "li", "xyi", "lyi"], ぅ: ["xu", "lu"], ぇ: ["xe", "le", "xye", "lye"], ぉ: ["xo", "lo"],
  ゃ: ["xya", "lya"], ゅ: ["xyu", "lyu"], ょ: ["xyo", "lyo"], ゎ: ["xwa", "lwa"],
  ゕ: ["xka", "lka"], ゖ: ["xke", "lke"],
  きゃ: ["kya"], きゅ: ["kyu"], きょ: ["kyo"], きぇ: ["kye"],
  ぎゃ: ["gya"], ぎゅ: ["gyu"], ぎょ: ["gyo"], ぎぇ: ["gye"],
  しゃ: ["sha", "sya"], しゅ: ["shu", "syu"], しょ: ["sho", "syo"], しぇ: ["she", "sye"], しぃ: ["syi"],
  じゃ: ["ja", "jya", "zya"], じゅ: ["ju", "jyu", "zyu"], じょ: ["jo", "jyo", "zyo"], じぇ: ["je", "jye", "zye"], じぃ: ["jyi", "zyi"],
  ちゃ: ["cha", "tya", "cya"], ちゅ: ["chu", "tyu", "cyu"], ちょ: ["cho", "tyo", "cyo"], ちぇ: ["che", "tye", "cye"], ちぃ: ["tyi", "cyi"],
  ぢゃ: ["dya"], ぢゅ: ["dyu"], ぢょ: ["dyo"],
  にゃ: ["nya"], にゅ: ["nyu"], にょ: ["nyo"], にぇ: ["nye"],
  ひゃ: ["hya"], ひゅ: ["hyu"], ひょ: ["hyo"], ひぇ: ["hye"],
  びゃ: ["bya"], びゅ: ["byu"], びょ: ["byo"], びぇ: ["bye"],
  ぴゃ: ["pya"], ぴゅ: ["pyu"], ぴょ: ["pyo"], ぴぇ: ["pye"],
  みゃ: ["mya"], みゅ: ["myu"], みょ: ["myo"], みぇ: ["mye"],
  りゃ: ["rya"], りゅ: ["ryu"], りょ: ["ryo"], りぇ: ["rye"],
  ふぁ: ["fa", "fwa"], ふぃ: ["fi", "fwi", "fyi"], ふぇ: ["fe", "fwe", "fye"], ふぉ: ["fo", "fwo"], ふゃ: ["fya"], ふゅ: ["fyu"], ふょ: ["fyo"],
  ゔぁ: ["va"], ゔぃ: ["vi", "vyi"], ゔぇ: ["ve", "vye"], ゔぉ: ["vo"], ゔゃ: ["vya"], ゔゅ: ["vyu"], ゔょ: ["vyo"],
  うぁ: ["wha"], うぃ: ["wi", "whi"], うぇ: ["we", "whe"], うぉ: ["who"], いぇ: ["ye"], すぃ: ["swi"],
  てぃ: ["thi", "t'i"], でぃ: ["dhi", "d'i"], てゅ: ["thu", "t'yu"], でゅ: ["dhu", "d'yu"], とぅ: ["twu", "t'u"], どぅ: ["dwu", "d'u"],
  つぁ: ["tsa"], つぃ: ["tsi"], つぇ: ["tse"], つぉ: ["tso"],
  くぁ: ["kwa", "qa", "qwa"], くぃ: ["qi", "kwi", "qwi", "qyi"], くぇ: ["qe", "kwe", "qwe", "qye"], くぉ: ["qo", "kwo", "qwo"],
  ぐぁ: ["gwa"], ぐぃ: ["gwi"], ぐぇ: ["gwe"], ぐぉ: ["gwo"],
  ー: ["-"],
  "。": ["."], "、": [","], "！": ["!"], "？": ["?"], "!": ["!"], "?": ["?"], ".": ["."], ",": [","],
};

const SMALL_TSU = ["xtu", "ltu", "xtsu", "ltsu"];
/** Depois de um "n" sozinho, estas teclas não fecham o ん: "na" é な e "nya" é にゃ. */
const KEEPS_N_OPEN = "aiueoyn'";

export type TypingOption = {
  keys: string;
  /** Quantos caracteres do texto a grafia cobre. */
  size: number;
  /** "n" sozinho: só vale como ん quando a tecla seguinte começa a próxima sílaba. */
  soft?: boolean;
};

export type TypingState = {
  chars: readonly string[];
  hira: readonly string[];
  /** Posição da sílaba atual em `chars`. */
  index: number;
  /** Teclas já aceitas da sílaba atual. */
  buffer: string;
  done: boolean;
};

export type PressResult = {
  state: TypingState;
  result: "hit" | "miss" | "ignored";
  /** O estado depois de cada conclusão. São duas quando a tecla fecha o "n" pendente e já é uma sílaba, como a vírgula. */
  passed: TypingState[];
};

/** A tecla sem a diferença de Caps Lock, Shift e largura. */
export const plainKey = (key: string) => key.normalize("NFKC").toLowerCase();

function literalKey(ch: string) {
  const plain = plainKey(ch);
  return /^[a-z0-9]$/.test(plain) ? plain : undefined;
}

export function optionsAt(hira: readonly string[], index: number): TypingOption[] {
  const ch = hira[index];
  if (ch === undefined) return [];

  if (ch === "ん") {
    const next = optionsAt(hira, index + 1);
    const full: TypingOption[] = ["nn", "n'", "xn"].map((keys) => ({ keys, size: 1 }));
    if (index + 1 >= hira.length) return full;
    const soft: TypingOption = { keys: "n", size: 1, soft: true };
    // Sinais que o app pula sozinho também fecham o ん, então olham para a sílaba seguinte.
    const suggested = next[0]?.keys[0];
    const closes = suggested !== undefined && !KEEPS_N_OPEN.includes(suggested);
    return closes ? [soft, ...full] : [...full, soft];
  }

  if (ch === "っ") {
    const doubled: TypingOption[] = [];
    for (const option of optionsAt(hira, index + 1)) {
      const first = option.keys[0]!;
      if (option.soft || !/[a-z]/.test(first) || "aiueonxl".includes(first)) continue;
      doubled.push({ keys: first + option.keys, size: 1 + option.size });
      if (option.keys.startsWith("ch")) doubled.push({ keys: `t${option.keys}`, size: 1 + option.size });
    }
    return [...doubled, ...SMALL_TSU.map((keys) => ({ keys, size: 1 }))];
  }

  const options: TypingOption[] = [];
  const pair = hira[index + 1] === undefined ? undefined : TABLE[ch + hira[index + 1]];
  if (pair) options.push(...pair.map((keys) => ({ keys, size: 2 })));
  const single = TABLE[ch];
  if (single) options.push(...single.map((keys) => ({ keys, size: 1 })));
  if (!options.length) {
    const literal = literalKey(ch);
    if (literal) options.push({ keys: literal, size: 1 });
  }
  return options;
}

/** Pula o que não se digita: aspas, colchetes, reticências, espaços. */
function skipUntypable(hira: readonly string[], index: number) {
  let at = index;
  while (at < hira.length && optionsAt(hira, at).length === 0) at++;
  return at;
}

export function createTyping(text: string, from = 0): TypingState {
  const chars = [...text];
  // toHiragana mantém um caractere por caractere, então as posições valem para os dois.
  const hira = [...toHiragana(text)];
  const index = skipUntypable(hira, from);
  return { chars, hira, index, buffer: "", done: index >= hira.length };
}

function commit(state: TypingState, option: TypingOption): TypingState {
  const index = skipUntypable(state.hira, state.index + option.size);
  return { ...state, index, buffer: "", done: index >= state.hira.length };
}

export function press(state: TypingState, rawKey: string): PressResult {
  const key = plainKey(rawKey);
  // Quem usa IME aperta espaço por hábito, para converter: não é um erro.
  if (state.done || [...key].length !== 1 || key === " ") return { state, result: "ignored", passed: [] };

  const options = optionsAt(state.hira, state.index);
  const soft = options.find((option) => option.soft && option.keys === state.buffer);

  const buffer = state.buffer + key;
  const matches = options.filter((option) => option.keys.startsWith(buffer));

  if (matches.length) {
    const exact = matches.find((option) => option.keys === buffer);
    if (exact && matches.every((option) => option.keys.length === buffer.length)) {
      const next = commit(state, exact);
      return { state: next, result: "hit", passed: [next] };
    }
    return { state: { ...state, buffer }, result: "hit", passed: [] };
  }

  if (soft && !KEEPS_N_OPEN.includes(key)) {
    const closed = commit(state, soft);
    const next = press(closed, key);
    if (next.result === "hit") return { ...next, passed: [closed, ...next.passed] };
  }
  return { state, result: "miss", passed: [] };
}

/**
 * Posição da sílaba que a pessoa está formando. Com o "n" de ん pendente, ou a consoante do っ já dobrada, é a
 * seguinte. `wrong` é a tecla errada, se houve: em "kinen", o "e" era o da sílaba seguinte e o que faltou foi fechar o ん.
 */
export function targetOf({ hira, index, buffer }: TypingState, wrong?: string) {
  const next = skipUntypable(hira, index + 1);
  if (next >= hira.length) return index;
  if (hira[index] === "ん") {
    const meant = wrong !== undefined && optionsAt(hira, next).some(({ keys }) => keys.startsWith(plainKey(wrong)));
    return buffer === "n" && !meant ? next : index;
  }
  const small = SMALL_TSU.some((keys) => keys.startsWith(buffer));
  return hira[index] === "っ" && buffer.length > 1 && !small ? next : index;
}

export type GuideUnit = { start: number; size: number; keys: string };

/** Grafia sugerida do ponto atual até o fim, respeitando o que já foi digitado na sílaba. */
export function guideFor(state: TypingState): GuideUnit[] {
  const units: GuideUnit[] = [];
  let index = state.index;
  let buffer = state.buffer;
  while (index < state.hira.length) {
    const option = optionsAt(state.hira, index).find((candidate) => candidate.keys.startsWith(buffer));
    if (option) units.push({ start: index, size: option.size, keys: option.keys });
    index += option?.size ?? 1;
    buffer = "";
  }
  return units;
}

export type Spellings = {
  text: string;
  keys: string[];
  /** A primeira metade já entrou sozinha, como o に de にょ: estas teclas completam sem apagar. */
  finish?: string[];
};

/** A sílaba da vez e todas as formas de digitá-la, para explicar por que a tecla `wrong` não coube. */
export function spellingsAt({ chars, hira, index, buffer }: TypingState, wrong: string): Spellings {
  const options = optionsAt(hira, index);
  const before = hira[index - 1];
  if (before && !buffer) {
    // "niyo" em にょ: o erro foi digitar as duas metades separadas.
    const whole = /[ぁぃぅぇぉゃゅょ]/.test(hira[index] ?? "") ? TABLE[before + hira[index]] : undefined;
    if (whole) return { text: chars.slice(index - 1, index + 1).join(""), keys: whole, finish: options.map((option) => option.keys) };
    // "konnyaku" em こんにゃく: os dois "n" fecharam o ん, e faltou o da sílaba seguinte.
    const [next] = options;
    if (before === "ん" && next?.keys.startsWith("n") && /[aiueoy]/.test(wrong)) {
      return { text: chars.slice(index - 1, index + next.size).join(""), keys: [`nn${next.keys}`] };
    }
  }
  const size = options[0]?.size ?? 1;
  // O "n" sozinho só fecha o ん quando é a sugestão: antes de vogal, y ou n, foi ele que causou o erro.
  const valid = options.filter((option) => option.size === size && (!option.soft || option === options[0]));
  return { text: chars.slice(index, index + size).join(""), keys: valid.map((option) => option.keys) };
}

/** Próxima tecla sugerida, ou undefined quando terminou. */
export function nextKey(state: TypingState): string | undefined {
  const remaining = guideFor(state)
    .slice(0, 2)
    .map((unit) => unit.keys)
    .join("");
  return remaining[state.buffer.length];
}

/** Romaji sugerido do texto inteiro. */
export const toRomajiGuide = (text: string) =>
  guideFor(createTyping(text))
    .map((unit) => unit.keys)
    .join("");

export type Syllable = { start: number; end: number; text: string };

/** Sílabas do texto, na escrita dele e com a posição, para a estatística. Pontuação, algarismos e letras ficam fora. */
export function syllablesOf(text: string): Syllable[] {
  const chars = [...text];
  const out: Syllable[] = [];
  let start = 0;
  while (start < chars.length) {
    const pair = chars.slice(start, start + 2).join("");
    const size = pair.length === 2 && TABLE[toHiragana(pair)] ? 2 : 1;
    const syllable = pair.slice(0, size);
    if (isKana(syllable)) out.push({ start, end: start + size, text: syllable });
    start += size;
  }
  return out;
}

/** O texto inteiro pode ser digitado? Falso quando sobra algum kanji sem leitura. */
export const isTypable = (text: string) => !hasKanji(text) && !createTyping(text).done;
