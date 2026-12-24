"use client";

import { useRef, type ComponentProps } from "react";
import { romajiToKana } from "@/lib/typing/convert";

export type KanaInputProps = Omit<ComponentProps<"input">, "value" | "onChange"> & {
  value: string;
  onValueChange: (value: string) => void;
};

/** Campo que troca romaji por kana durante a digitação e não interfere no IME do sistema. */
export function KanaInput({ value, onValueChange, ...props }: KanaInputProps) {
  const composing = useRef(false);
  return (
    <input
      lang="ja"
      type="text"
      autoComplete="off"
      autoCorrect="off"
      autoCapitalize="none"
      spellCheck={false}
      value={value}
      onCompositionStart={() => {
        composing.current = true;
      }}
      onCompositionEnd={(event) => {
        composing.current = false;
        // O IME entrega kana ou kanji, que passam iguais. O teclado do Android compõe até letras romanas.
        onValueChange(romajiToKana(event.currentTarget.value));
      }}
      onChange={(event) => {
        const { value: text, selectionStart } = event.currentTarget;
        // No meio do texto, converter jogaria o cursor para o fim.
        const atEnd = selectionStart === null || selectionStart === text.length;
        onValueChange(composing.current || !atEnd ? text : romajiToKana(text));
      }}
      {...props}
    />
  );
}
