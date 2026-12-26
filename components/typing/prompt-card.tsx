import type { ReactNode } from "react";
import { AudioButton } from "@/components/app/audio-button";
import { Ruby, SentenceText } from "@/components/app/jp-text";
import type { TypingPrompt } from "@/lib/typing/lessons";
import { guideFor, type TypingState } from "@/lib/typing/romaji";
import { cn } from "@/lib/utils";

/** Significado ou tradução do texto da vez. */
export function PromptMeaning({ prompt }: { prompt: TypingPrompt }) {
  return prompt.meaning && <p className="text-center text-base text-ink-soft">{prompt.meaning}</p>;
}

/** Texto original, com kanji. Uma palavra solta aparece maior que uma frase. */
export function PromptText({ prompt, furigana }: { prompt: TypingPrompt; furigana: boolean }) {
  const [first] = prompt.tokens ?? [];
  if (!prompt.tokens || !first) return null;
  if (prompt.word) {
    return (
      <p lang="ja" className="text-center text-display-lg font-medium text-ink">
        <Ruby text={first[0]} reading={first[1]} show={furigana} />
      </p>
    );
  }
  return <SentenceText tokens={prompt.tokens} furigana={furigana} className="text-center text-display-sm" />;
}

/** Ouvir o texto da vez, no canto do cartão. Fica acima do campo invisível, que cobre o cartão. */
export function PromptAudio({ prompt }: { prompt: TypingPrompt }) {
  const className = "absolute top-3 right-3 z-base";
  if (prompt.word) return <AudioButton kind="palavras" id={prompt.word.i} className={className} />;
  return <AudioButton kind="frases" id={prompt.sentence} className={className} />;
}

/** Leitura em kana, com o que já foi digitado, a sílaba da vez e o que falta. */
export function KanaLine({ typing, hidden = false, revealed = 0, size }: { typing: TypingState; hidden?: boolean; revealed?: number; size: "lg" | "md" }) {
  const current = guideFor(typing)[0];
  const end = current ? current.start + current.size : typing.chars.length;
  return (
    <p lang="ja" className={cn("text-center break-all", size === "lg" ? "text-display-lg" : "text-display-sm leading-loose")}>
      {typing.chars.map((char, index) => {
        const done = index < typing.index;
        const active = !done && index < end;
        const covered = hidden && !done && index >= revealed;
        return (
          <span
            key={index}
            className={cn(
              "border-b-2 border-transparent",
              done ? "text-ink-muted" : "text-ink",
              active && "border-accent-line bg-accent-soft",
            )}
          >
            {covered ? "・" : char}
          </span>
        );
      })}
    </p>
  );
}

/** Romaji sugerido, com as teclas já aceitas da sílaba da vez apagadas. */
export function RomajiGuide({ typing }: { typing: TypingState }) {
  const units = guideFor(typing);
  return (
    <p className="text-center font-mono text-lead break-all text-ink-muted">
      {units.map((unit, index) =>
        index === 0 ? (
          <span key={unit.start} className="text-ink">
            <span className="opacity-40">{unit.keys.slice(0, typing.buffer.length)}</span>
            {unit.keys.slice(typing.buffer.length)}
          </span>
        ) : (
          <span key={unit.start}>{unit.keys}</span>
        ),
      )}
    </p>
  );
}

export function PromptFrame({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn("relative flex min-h-72 flex-col justify-center gap-5 rounded-card border border-line bg-surface p-5 has-[input:focus-visible]:border-accent-line md:p-8", className)}>
      {children}
    </div>
  );
}
