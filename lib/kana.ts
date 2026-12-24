/** Utilidades de kana sem dependências, usadas no app inteiro. */

const KANJI_RE = /[\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF々〆ヵヶ]/;
const ONLY_KANA_RE = /^[\u3041-\u3096\u309D\u309E\u30A1-\u30FA\u30FC\u30FD\u30FE]+$/;

export const hasKanji = (text: string) => KANJI_RE.test(text);
export const isKana = (text: string) => ONLY_KANA_RE.test(text);

export function toHiragana(text: string) {
  let out = "";
  for (const ch of text) {
    const code = ch.codePointAt(0)!;
    out += code >= 0x30a1 && code <= 0x30f6 ? String.fromCodePoint(code - 0x60) : ch;
  }
  return out;
}

export function toKatakana(text: string) {
  let out = "";
  for (const ch of text) {
    const code = ch.codePointAt(0)!;
    out += code >= 0x3041 && code <= 0x3096 ? String.fromCodePoint(code + 0x60) : ch;
  }
  return out;
}

/** Forma de comparação: largura normal, minúsculas, sem espaços nem pontuação, katakana como hiragana. */
export function normalizeAnswer(text: string) {
  return toHiragana(text.normalize("NFKC").toLowerCase()).replace(/[\s。、．，,.!?！？「」『』・…~〜～]/g, "");
}
