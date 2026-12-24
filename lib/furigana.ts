import { hasKanji, toHiragana } from "@/lib/kana";

export type RubyPart = { text: string; ruby?: string };

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Divide a palavra em trechos e põe a leitura só sobre os kanji:
 * 食べ物 + たべもの vira 食(た) べ 物(もの).
 */
export function splitRuby(surface: string, reading: string | null | undefined): RubyPart[] {
  if (!reading || !hasKanji(surface)) return [{ text: surface }];

  const runs: { text: string; kanji: boolean }[] = [];
  for (const ch of surface) {
    const kanji = hasKanji(ch) || /[0-9０-９]/.test(ch);
    const last = runs.at(-1);
    if (last && last.kanji === kanji) last.text += ch;
    else runs.push({ text: ch, kanji });
  }

  const pattern = runs.map((run) => (run.kanji ? "(.+?)" : escape(toHiragana(run.text)))).join("");
  const match = toHiragana(reading).match(new RegExp(`^${pattern}$`));
  if (!match) return [{ text: surface, ruby: reading }];

  let group = 1;
  return runs.map((run) => (run.kanji ? { text: run.text, ruby: match[group++] } : { text: run.text }));
}
