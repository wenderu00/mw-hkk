"use client";

import { Eye, X } from "lucide-react";
import { useEffect, useEffectEvent, useImperativeHandle, useReducer, useRef, useState, type KeyboardEvent, type Ref } from "react";
import { Countdown } from "@/components/app/countdown";
import { KeyboardMap } from "@/components/typing/keyboard-map";
import { KanaLine, PromptAudio, PromptFrame, PromptMeaning, PromptText, RomajiGuide } from "@/components/typing/prompt-card";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { Kbd } from "@/components/ui/kbd";
import { Progress } from "@/components/ui/progress";
import { hasKanji } from "@/lib/kana";
import type { Settings } from "@/lib/settings";
import { accuracy, kpm } from "@/lib/stats";
import type { TypingPrompt } from "@/lib/typing/lessons";
import { nextKey } from "@/lib/typing/romaji";
import { roundReducer, startRound, type Round } from "@/lib/typing/round";
import { cn } from "@/lib/utils";

/** Encerra a rodada aberta quando outro treino toma o lugar dela. */
export type TrainerHandle = { leave: () => void };

const either = new Intl.ListFormat("pt-BR", { type: "disjunction" });

export type TypingTrainerProps = {
  ref?: Ref<TrainerHandle>;
  prompts: TypingPrompt[];
  settings: Settings;
  seconds?: number;
  onFinish: (round: Round) => void;
  /** Sair antes do fim. Recebe a rodada como ela ficou. */
  onLeave: (round: Round) => void;
};

export function TypingTrainer({ ref, prompts, settings, seconds, onFinish, onLeave }: TypingTrainerProps) {
  const guided = settings.guide === "romaji";
  const [round, dispatch] = useReducer(roundReducer, prompts, (list) => startRound(list, { recall: settings.guide === "nenhuma" }));
  const [imeOn, setImeOn] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  /** Letras da composição em andamento que já foram tratadas. */
  const taken = useRef("");

  const prompt = round.prompts[Math.min(round.position, round.prompts.length - 1)]!;
  const { phase, typing } = round;
  const key = nextKey(typing);
  // Um texto todo em kana já é a própria leitura: aparece uma vez só e não tem o que esconder.
  const plain = prompt.tokens?.every(([text]) => !hasKanji(text)) ?? true;
  const covered = round.recall && !plain;

  const finish = useEffectEvent(onFinish);
  useEffect(() => {
    if (phase === "fim") finish(round);
  }, [phase, round]);

  const leave = () => onLeave(roundReducer(round, { type: "stop", at: performance.now() }));
  useImperativeHandle(ref, () => ({ leave }));

  // O foco volta ao campo a cada texto e a cada erro: a escolha do kanji pode ter passado pelo mouse.
  useEffect(() => {
    if (phase !== "fim") field.current?.focus();
  }, [round.position, phase, round.wrongChoices]);

  // Um clique fora do cartão, ou o segundo de um clique duplo na lição, tira o foco do campo. A primeira letra o devolve.
  useEffect(() => {
    const restore = (event: globalThis.KeyboardEvent) => {
      const letter = event.key.length === 1 && !event.ctrlKey && !event.altKey && !event.metaKey;
      if (letter && document.activeElement?.matches("body, main")) field.current?.focus();
    };
    document.addEventListener("keydown", restore);
    return () => document.removeEventListener("keydown", restore);
  }, []);

  function receive(input: HTMLInputElement, composing: boolean) {
    const composed = /[\u3040-\u30ff\u4e00-\u9fff]/.test(input.value);
    if (composed) setImeOn(true);
    // Com o IME ligado, o "k" que começou a composição virou か: ele sai.
    const text = composed ? "" : input.value;
    const at = performance.now();
    // O teclado do Android compõe até letras soltas: durante a composição, só conta o que mudou nela.
    let kept = 0;
    while (kept < taken.current.length && taken.current[kept] === text[kept]) kept++;
    for (let left = taken.current.length; left > kept; left--) dispatch({ type: "erase", at });
    for (const key of text.slice(kept)) dispatch({ type: "key", key, at });
    taken.current = text;
    // Mexer no campo no meio de uma composição a interrompe, então ele só esvazia depois.
    if (composing) return;
    taken.current = "";
    input.value = "";
  }

  function reveal() {
    dispatch({ type: "reveal" });
    field.current?.focus();
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    // Ctrl+1 é um atalho do navegador, não uma resposta.
    const shortcut = event.ctrlKey || event.altKey || event.metaKey;
    const choice = phase === "kanji" && !shortcut ? prompt.candidates?.[Number(event.key) - 1] : undefined;
    if (choice) {
      event.preventDefault();
      dispatch({ type: "choose", choice, at: performance.now() });
      return;
    }
    // Fora de uma composição o campo está sempre vazio, e apagar não gera um evento de texto.
    if (event.key === "Backspace" && !event.nativeEvent.isComposing) dispatch({ type: "erase", at: performance.now() });
    if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
    event.preventDefault();
    if (covered && phase === "digitando") reveal();
  }

  return (
    <section aria-label="Rodada de digitação" className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <h1 className="sr-only">Rodada de digitação</h1>
      <div className="flex items-center gap-4">
        <IconButton aria-label="Sair da rodada" size="sm" onClick={leave}>
          <X aria-hidden="true" />
        </IconButton>
        {seconds ? (
          <Countdown seconds={seconds} onEnd={() => dispatch({ type: "stop", at: performance.now() })} />
        ) : (
          <Progress
            className="flex-1"
            value={round.position}
            max={prompts.length}
            size="sm"
            aria-label="Textos digitados"
            valueText={`${round.position} de ${prompts.length}`}
          />
        )}
        <p className="flex gap-4 font-mono text-mono-sm text-ink-soft tabular-nums">
          <span>{round.ms > 2000 ? kpm(round.kana, round.ms) : 0} kana/min</span>
          <span>{round.hits + round.misses ? `${accuracy(round.hits, round.misses)}%` : "–"}</span>
        </p>
      </div>

      {imeOn && (
        <Alert
          tone="warning"
          title="O IME do sistema está ligado"
          onDismiss={() => {
            setImeOn(false);
            field.current?.focus();
          }}
        >
          Neste modo o app faz a conversão. Mude o teclado para letras romanas ou ligue a opção “IME do sistema”.
        </Alert>
      )}

      <PromptFrame>
        {/* O campo invisível cobre o cartão: um toque abre o teclado do celular. */}
        <input
          ref={field}
          type="text"
          aria-label="Digite a leitura em romaji"
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="none"
          spellCheck={false}
          className="absolute inset-0 size-full cursor-default bg-transparent text-transparent caret-transparent outline-none"
          onInput={(event) => receive(event.currentTarget, (event.nativeEvent as InputEvent).isComposing)}
          onCompositionEnd={(event) => receive(event.currentTarget, false)}
          onKeyDown={onKeyDown}
        />

        {/* Com a leitura escondida, a voz a entregaria. */}
        {!covered && <PromptAudio prompt={prompt} />}
        {/* Na escolha do kanji, a escrita na tela seria a resposta. */}
        {!plain && phase !== "kanji" && <PromptText prompt={prompt} furigana={false} />}
        <PromptMeaning prompt={prompt} />

        {phase === "kanji" && prompt.candidates ? (
          <KanjiChoices
            reading={prompt.kana}
            candidates={prompt.candidates}
            wrong={round.wrongChoices}
            onChoose={(choice) => dispatch({ type: "choose", choice, at: performance.now() })}
          />
        ) : (
          phase === "digitando" && (
            <>
              <KanaLine typing={typing} hidden={covered} revealed={round.revealed} size={plain && (!prompt.tokens || prompt.word) ? "lg" : "md"} />
              {guided ? <RomajiGuide typing={typing} /> : <p className="min-h-8 text-center font-mono text-lead text-ink">{typing.buffer}</p>}
            </>
          )
        )}
      </PromptFrame>

      <p aria-live="polite" className="min-h-6 text-center text-base text-danger-text">
        {phase === "digitando" && round.correction ? (
          <>
            Tecla errada: <span className="font-mono">{round.correction.key}</span>. <span lang="ja">{round.correction.text}</span> se digita{" "}
            <span className="font-mono">{either.format(round.correction.keys)}</span>
            {round.correction.finish && (
              <>
                . Apague e digite de novo, ou complete com <span className="font-mono">{either.format(round.correction.finish)}</span>
              </>
            )}
          </>
        ) : (
          round.wrongKey && `Tecla errada: ${round.wrongKey}`
        )}
      </p>

      {round.recall && (
        <div className="flex min-h-control items-center justify-center">
          {covered && phase === "digitando" && (
            <Button variant="ghost" onClick={reveal}>
              <Eye aria-hidden="true" />
              Mostrar a próxima sílaba
              <Kbd className="hidden md:inline-flex">Enter</Kbd>
            </Button>
          )}
        </div>
      )}

      {phase === "digitando" && <p className="hidden text-center text-sm text-ink-muted pointer-coarse:block">Toque no cartão para abrir o teclado.</p>}
      {settings.keyboard && <KeyboardMap next={guided && phase === "digitando" ? key : undefined} wrong={round.wrongKey} />}
    </section>
  );
}

function KanjiChoices({ reading, candidates, wrong, onChoose }: { reading: string; candidates: string[]; wrong: string[]; onChoose: (choice: string) => void }) {
  return (
    <div className="relative z-base flex flex-col items-center gap-4">
      <p className="text-base text-ink-soft">
        Qual é a escrita de <span lang="ja">{reading}</span>?
      </p>
      <ol className="grid w-full max-w-md grid-cols-2 gap-2">
        {candidates.map((candidate, index) => {
          const failed = wrong.includes(candidate);
          return (
            <li key={candidate} className="flex">
              <Button
                variant="secondary"
                disabled={failed}
                onClick={() => onChoose(candidate)}
                className={cn("flex-1 justify-start gap-3", failed && "border-danger-text text-danger-text line-through")}
              >
                <Kbd aria-hidden="true" className="hidden md:inline-flex">
                  {index + 1}
                </Kbd>
                <span lang="ja" className="text-lead">
                  {candidate}
                </span>
              </Button>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
