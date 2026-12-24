import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { splitRuby } from "@/lib/furigana";
import type { Token } from "@/lib/data/types";

/** Palavra com a leitura só sobre os kanji. */
export function Ruby({ text, reading, show = true }: { text: string; reading?: string | null; show?: boolean }) {
  if (!show || !reading) return text;
  return splitRuby(text, reading).map((part, index) =>
    part.ruby ? (
      <ruby key={index}>
        {part.text}
        <rt>{part.ruby}</rt>
      </ruby>
    ) : (
      <span key={index}>{part.text}</span>
    ),
  );
}

export type SentenceTextProps = {
  tokens: readonly Token[];
  furigana?: boolean;
  /** Posição do trecho trocado por `blank`. */
  target?: number;
  blank?: ReactNode;
  /** Quando existe, cada palavra vira um botão que abre o verbete. */
  onWord?: (id: number) => void;
  className?: string;
};

/** Frase japonesa segmentada em palavras. */
export function SentenceText({ tokens, furigana = false, target, blank, onWord, className }: SentenceTextProps) {
  return (
    <p lang="ja" className={cn("leading-loose text-ink", className)}>
      {tokens.map((token, index) => {
        if (index === target && blank !== undefined) return <span key={index}>{blank}</span>;
        const [text, reading, id] = token;
        const body = <Ruby text={text} reading={reading} show={furigana} />;
        if (!onWord || !id) return <span key={index}>{body}</span>;
        return (
          <button
            key={index}
            type="button"
            onClick={() => onWord(id)}
            className="cursor-pointer rounded-mark decoration-line-control decoration-dotted underline-offset-8 transition-colors duration-base hover:bg-accent-soft hover:underline"
          >
            {body}
          </button>
        );
      })}
    </p>
  );
}
