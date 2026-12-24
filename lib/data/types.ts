/** Níveis do JLPT, do mais fácil (5) ao mais difícil (1). */
export type Level = 5 | 4 | 3 | 2 | 1;
export const LEVELS: readonly Level[] = [5, 4, 3, 2, 1];

/** Vezes que cada palavra aparece nas frases de cada nível, de public/data/coverage.json: [id, vezes]. */
export type WordUses = Record<`n${Level}`, [id: number, count: number][]>;

/** Verbete compacto de public/data/words.json. */
export type Word = {
  /** ID no JMdict. */
  i: number;
  /** Forma em kanji, vazia quando a palavra só existe em kana. */
  k: string;
  /** Leitura em kana. */
  r: string;
  /** Significados em português, separados por ponto e vírgula. */
  g: string;
  /** Classes gramaticais do JMdict, separadas por vírgula. */
  p: string;
  /** Nível JLPT, ou 0 quando a palavra está fora das listas. */
  l: Level | 0;
  /** 1 quando a palavra costuma ser escrita em kana. */
  u?: 1;
  /** Outras palavras com a mesma leitura, para a etapa kana→kanji. */
  h?: string[];
  /** Outras escritas comuns da palavra: 御飯 para ご飯. */
  x?: string[];
};

/**
 * Trecho da frase. Um elemento só é texto sem verbete (pontuação, nomes).
 * [texto, leitura, id, outras leituras]: leitura "" quando já é kana, null quando desconhecida.
 */
export type Token = [string] | [string, string | null, number] | [string, string | null, number, string[]];

export type Sentence = {
  id: number;
  jp: string;
  /** Tradução em português. */
  pt: string;
  t: Token[];
  /** 1 quando a leitura da frase inteira é conhecida e dá para digitá-la. */
  ty: 0 | 1;
};

/** Palavra do nível com as frases em que ela aparece: [id da frase, posição do trecho]. */
export type LevelItem = { w: number; s: [number, number][] };

export type LevelData = { v: number; level: Level; items: LevelItem[]; sentences: Sentence[] };
