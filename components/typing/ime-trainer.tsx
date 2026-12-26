"use client";

import { ArrowRight, X } from "lucide-react";
import { useEffect, useImperativeHandle, useRef, useState, type Ref } from "react";
import { Countdown } from "@/components/app/countdown";
import { PromptAudio, PromptFrame, PromptMeaning, PromptText } from "@/components/typing/prompt-card";
import type { TrainerHandle } from "@/components/typing/typing-trainer";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { normalizeAnswer } from "@/lib/kana";
import type { Settings } from "@/lib/settings";
import { writtenOf, type TypingPrompt } from "@/lib/typing/lessons";
import { diffText, imeResult, spentSince, type ImeResult } from "@/lib/typing/round";
import { cn } from "@/lib/utils";

export type ImeTrainerProps = {
  ref?: Ref<TrainerHandle>;
  prompts: TypingPrompt[];
  settings: Settings;
  seconds?: number;
  onFinish: (result: ImeResult) => void;
  /** Sair antes do fim. Recebe o que já foi feito. */
  onLeave: (result: ImeResult) => void;
};

/** Treino com o IME do computador ou do celular: vale o texto final, com kanji. */
export function ImeTrainer({ ref, prompts, settings, seconds, onFinish, onLeave }: ImeTrainerProps) {
  const [position, setPosition] = useState(0);
  const [value, setValue] = useState("");
  const [checked, setChecked] = useState<{ right: boolean; typed: string } | null>(null);
  /** Quantos textos já ficaram certos. */
  const [done, setDone] = useState(0);
  /** Erros de cada texto, na primeira conferência. */
  const [misses, setMisses] = useState<number[]>([]);
  const clock = useRef<{ ms: number; lastAt?: number }>({ ms: 0 });
  const field = useRef<HTMLInputElement>(null);
  const prompt = prompts[position]!;
  const expected = writtenOf(prompt);

  useEffect(() => {
    field.current?.focus();
  }, [position]);

  function tick() {
    const at = performance.now();
    clock.current = { ms: clock.current.ms + spentSince(clock.current.lastAt, at), lastAt: at };
  }

  function total() {
    tick();
    return imeResult(prompts.slice(0, done), misses, clock.current.ms);
  }

  const leave = () => onLeave(total());
  useImperativeHandle(ref, () => ({ leave }));

  function check() {
    if (!value.trim()) return;
    tick();
    clock.current.lastAt = undefined;
    const right = normalizeAnswer(value) === normalizeAnswer(expected);
    const wrong = diffText(value, expected).reduce((sum, part) => sum + (part.ok ? 0 : [...part.text].length), 0);
    if (right) setDone(position + 1);
    if (misses.length === position) setMisses([...misses, right ? 0 : Math.max(1, wrong)]);
    setChecked({ right, typed: value });
  }

  function advance() {
    if (!checked?.right) {
      setChecked(null);
      field.current?.focus();
      return;
    }
    if (position + 1 === prompts.length) {
      onFinish(total());
      return;
    }
    setValue("");
    setChecked(null);
    setPosition(position + 1);
  }

  const onlyKana = checked && !checked.right && normalizeAnswer(checked.typed) === normalizeAnswer(prompt.kana);

  return (
    <section aria-label="Rodada com o IME do sistema" className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <h1 className="sr-only">Rodada com o IME do sistema</h1>
      <div className="flex items-center gap-4">
        <IconButton aria-label="Sair da rodada" size="sm" onClick={leave}>
          <X aria-hidden="true" />
        </IconButton>
        {seconds ? (
          <Countdown seconds={seconds} onEnd={() => onFinish(total())} />
        ) : (
          <Progress className="flex-1" value={position} max={prompts.length} size="sm" aria-label="Textos digitados" valueText={`${position} de ${prompts.length}`} />
        )}
      </div>

      <PromptFrame>
        {settings.guide !== "nenhuma" && <PromptAudio prompt={prompt} />}
        <PromptText prompt={prompt} furigana={settings.guide !== "nenhuma"} />
        <PromptMeaning prompt={prompt} />
        <form
          className="mx-auto flex w-full max-w-xl flex-col gap-3 sm:flex-row"
          onSubmit={(event) => {
            event.preventDefault();
            if (checked) advance();
            else check();
          }}
        >
          <Input
            ref={field}
            lang="ja"
            size="lg"
            value={value}
            aria-label="Digite o texto com o IME"
            aria-invalid={checked?.right === false || undefined}
            aria-describedby="resultado-ime"
            autoComplete="off"
            spellCheck={false}
            className="text-lead"
            onChange={(event) => {
              tick();
              setValue(event.target.value);
              if (checked) setChecked(null);
            }}
          />
          <Button type="submit" size="lg" disabled={!value.trim()}>
            {checked?.right ? "Continuar" : "Conferir"}
            {checked?.right && <ArrowRight aria-hidden="true" />}
          </Button>
        </form>
        <div id="resultado-ime" role="status" className="min-h-8 text-center text-base">
          {checked?.right && <p className="text-success-text">Certo.</p>}
          {onlyKana && <p className="text-warning-text">A leitura está certa. Falta converter para kanji com a barra de espaço.</p>}
          {checked && !checked.right && !onlyKana && (
            <p lang="ja" className="text-lead">
              {diffText(checked.typed, expected).map((part, index) => (
                <span
                  key={index}
                  className={cn(part.ok ? "text-ink-muted" : "border-b-2 border-danger-text text-danger-text", part.extra && "border-transparent line-through")}
                >
                  {part.text}
                </span>
              ))}
            </p>
          )}
        </div>
      </PromptFrame>
      <p className="text-center text-sm text-ink-muted">Ligue o teclado japonês do sistema, digite em romaji, converta com a barra de espaço e confirme com Enter.</p>
    </section>
  );
}
