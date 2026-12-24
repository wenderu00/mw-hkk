import { TABLE } from "@/lib/typing/romaji";

/** Romaji → kana, do jeito que um IME converte enquanto a pessoa digita. */
const KANA_BY_KEYS = new Map<string, string>();
for (const [kana, spellings] of Object.entries(TABLE)) {
  for (const keys of spellings) {
    if (/^[a-z-]/.test(keys) && !KANA_BY_KEYS.has(keys)) KANA_BY_KEYS.set(keys, kana);
  }
}
for (const keys of ["xtu", "ltu", "xtsu", "ltsu"]) KANA_BY_KEYS.set(keys, "っ");
KANA_BY_KEYS.set("xn", "ん");

const PUNCTUATION: Record<string, string> = { ".": "。", ",": "、", "!": "！", "?": "？" };
const LONGEST = Math.max(...[...KANA_BY_KEYS.keys()].map((keys) => keys.length));

/**
 * Converte o que já forma sílaba e deixa o resto em letras: "tabem" vira "たべm".
 * Com `final`, um n solto no fim também vira ん.
 */
export function romajiToKana(text: string, final = false) {
  const keys = text.normalize("NFKC").toLowerCase();
  let out = "";
  let at = 0;
  while (at < keys.length) {
    const ch = keys[at]!;
    const next = keys[at + 1];

    if (ch === "n") {
      if (next === "n" || next === "'") {
        out += "ん";
        at += 2;
        continue;
      }
      if (next === undefined ? final : !/[aiueoy]/.test(next)) {
        out += "ん";
        at += 1;
        continue;
      }
    }

    if (/[a-z]/.test(ch) && !/[aiueon]/.test(ch) && (next === ch || keys.startsWith("tch", at))) {
      out += "っ";
      at += 1;
      continue;
    }

    let matched = false;
    for (let size = Math.min(LONGEST, keys.length - at); size > 0; size--) {
      const kana = KANA_BY_KEYS.get(keys.slice(at, at + size));
      if (!kana) continue;
      out += kana;
      at += size;
      matched = true;
      break;
    }
    if (matched) continue;

    out += PUNCTUATION[ch] ?? ch;
    at += 1;
  }
  return out;
}
