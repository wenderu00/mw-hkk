"use client";

import { ArrowRight, CircleCheck, CircleX, Lightbulb, X } from "lucide-react";
import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import { AudioButton } from "@/components/app/audio-button";
import { Countdown } from "@/components/app/countdown";
import { KanaInput } from "@/components/app/kana-input";
import { Ruby, SentenceText } from "@/components/app/jp-text";
import { isSecondClick } from "@/components/app/second-click";
import { warnUnsaved } from "@/components/app/warn-unsaved";
import { WordDialog } from "@/components/app/word-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { Kbd } from "@/components/ui/kbd";
import { Progress } from "@/components/ui/progress";
import { judge, readingOf, typingSlip } from "@/lib/cloze/answer";
import { isFinished, runReducer, startRun, type Run } from "@/lib/cloze/run";
import type { ClozeCard } from "@/lib/cloze/session";
import { displayForm, shortGloss } from "@/lib/data/words";
import type { Corpus } from "@/lib/hooks";
import type { AnswerMode, Settings } from "@/lib/settings";
import { pointsFor, recordAnswer } from "@/lib/stats";
import { cn } from "@/lib/utils";

/** Um Enter repetido por engano gastaria a segunda tentativa antes de a pessoa ler o aviso. */
const REPEATED_ENTER_MS = 600;

export type ClozeSessionProps = {
  cards: ClozeCard[];
  corpus: Corpus;
  settings: Settings;
  answerMode: AnswerMode;
  /** Duração em segundos no modo contra o relógio. */
  seconds?: number;
  source: "cloze" | "texto";
  onFinish: (run: Run) => void;
  onLeave: () => void;
};

export function ClozeSession({ cards, corpus, settings, answerMode, seconds, source, onFinish, onLeave }: ClozeSessionProps) {
  const [run, dispatch] = useReducer(runReducer, cards, startRun);
  const [input, setInput] = useState("");
  const [openWord, setOpenWord] = useState<number | null>(null);
  const startedAt = useRef(0);
  const refused = useRef({ given: "", at: 0 });
  const nextButton = useRef<HTMLButtonElement>(null);
  const field = useRef<HTMLInputElement>(null);

  const timed = seconds !== undefined;
  const typed = answerMode === "digitar";
  const card = run.queue[run.position];
  const token = card?.sentence.t[card.target];
  const { answer } = run;
  const finished = isFinished(run);
  const hits = run.results.filter((result) => result.correct).length;

  useEffect(() => {
    startedAt.current = performance.now();
    if (typed) field.current?.focus();
  }, [run.position, typed]);

  useEffect(() => {
    if (finished) onFinish(run);
  }, [finished, onFinish, run]);

  const next = useCallback(() => {
    setInput("");
    dispatch({ type: "next" });
  }, []);

  function submit(given: string) {
    if (!card || !token || answer || !given.trim()) return;
    if (given === refused.current.given && performance.now() - refused.current.at < REPEATED_ENTER_MS) return;
    const verdict = judge(given, token, card.word);
    if (verdict === "forma" && typed && !run.retry && !timed) {
      refused.current = { given, at: performance.now() };
      dispatch({ type: "retry" });
      return;
    }
    const correct = verdict === "certa";
    const outcome = { correct, typed, helped: run.hints > 0 || run.retry, ms: performance.now() - startedAt.current };
    const points = card.repeat ? 0 : pointsFor(outcome, run.combo);
    dispatch({ type: "answer", given, verdict, points, requeue: !timed });
    recordAnswer({
      word: card.word,
      outcome,
      sentenceId: card.sentence.id,
      points,
      tracked: card.tracked && !card.repeat,
      source,
    }).catch(warnUnsaved);
  }

  // Contra o relógio, a próxima vem sozinha: um erro fica mais tempo na tela.
  useEffect(() => {
    if (!answer) return;
    if (!timed) {
      nextButton.current?.focus();
      return;
    }
    const timer = setTimeout(next, answer.correct ? 450 : 1600);
    return () => clearTimeout(timer);
  }, [answer, timed, next]);

  useEffect(() => {
    if (typed || answer || !card) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey || openWord !== null) return;
      const choice = card.choices[Number(event.key) - 1];
      if (choice) {
        event.preventDefault();
        submit(choice);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (!card || !token) return null;

  const reading = readingOf(token);
  const showFurigana = settings.furigana === "sempre" || (settings.furigana === "depois" && Boolean(answer));
  const done = run.results.length;
  const slip = typed && answer && !answer.correct ? typingSlip(answer.given, token) : undefined;

  return (
    <section aria-label="Sessão de frases" className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <h1 className="sr-only">Sessão de frases</h1>
      <div className="flex items-center gap-4">
        <IconButton aria-label="Sair da sessão" size="sm" onClick={onLeave}>
          <X aria-hidden="true" />
        </IconButton>
        {timed ? (
          <Countdown seconds={seconds} onEnd={() => onFinish(run)} />
        ) : (
          <Progress
            className="flex-1"
            value={done}
            max={cards.length}
            size="sm"
            aria-label="Frases respondidas"
            valueText={`${done} de ${cards.length}`}
          />
        )}
        <p className="font-mono text-mono-sm text-ink-soft tabular-nums">
          {timed ? `${hits} ${hits === 1 ? "certa" : "certas"}` : `${done}/${cards.length}`}
        </p>
      </div>

      <div className="flex flex-col gap-6 rounded-card border border-line bg-surface p-5 md:p-8">
        <div className="flex min-h-9 flex-wrap items-center gap-2">
          {card.isNew && !card.repeat && <Badge tone="info">palavra nova</Badge>}
          {card.repeat && <Badge tone="warning">de novo</Badge>}
          {card.word.l > 0 && !card.ask && (
            <Badge appearance="outline">N{card.word.l}</Badge>
          )}
          {card.ask && (
            <Badge tone="accent">
              <span lang="ja">{card.ask.base}</span> → {card.ask.form}
            </Badge>
          )}
          {run.combo >= 3 && <Badge tone="accent">{run.combo} seguidas</Badge>}
          {/* Antes da resposta, a voz diria a palavra que falta. Contra o relógio, a próxima frase a cortaria no meio. */}
          {answer &&
            (card.sentence.id === undefined ? (
              <AudioButton kind="palavras" id={card.word.i} autoPlay={!timed} className="ms-auto" />
            ) : (
              <AudioButton kind="frases" id={card.sentence.id} autoPlay={!timed} className="ms-auto" />
            ))}
        </div>

        <form
          id="resposta"
          onSubmit={(event) => {
            event.preventDefault();
            submit(input);
          }}
        >
          <SentenceText
            key={card.turn}
            tokens={card.sentence.t}
            furigana={showFurigana}
            target={card.target}
            onWord={answer ? setOpenWord : undefined}
            className="text-display-sm md:text-display-md"
            blank={
              answer ? (
                <button
                  type="button"
                  onClick={() => setOpenWord(card.word.i)}
                  className={cn("mx-1 cursor-pointer border-b-2 font-medium", answer.correct ? "border-success-text text-success-text" : "border-danger-text text-danger-text")}
                >
                  <Ruby text={token[0]} reading={token[1]} show={settings.furigana !== "nunca"} />
                </button>
              ) : typed ? (
                <KanaInput
                  ref={field}
                  value={input}
                  onValueChange={setInput}
                  aria-label="Palavra que falta"
                  aria-describedby={card.sentence.pt ? "traducao" : undefined}
                  enterKeyHint="done"
                  style={{ width: `${Math.max([...(reading ?? token[0])].length, 2) + 1.5}em` }}
                  className="mx-1 inline-block max-w-full border-b-2 border-accent-line bg-transparent px-1 text-center text-ink outline-none focus-visible:bg-accent-soft"
                />
              ) : (
                <span className="mx-1 inline-block w-20 border-b-2 border-accent-line text-center text-ink-muted">
                  <span aria-hidden="true">&nbsp;</span>
                  <span className="sr-only" lang="pt-BR">
                    lacuna
                  </span>
                </span>
              )
            }
          />
        </form>

        {card.sentence.pt && (
          <p id="traducao" className="text-lead text-ink-soft">
            {card.sentence.pt}
          </p>
        )}

        {!answer && run.hints > 0 && (
          <p className="text-base text-ink-soft">
            <span className="font-mono text-mono-xs tracking-kicker text-ink-muted uppercase">Dica </span>
            {shortGloss(card.word)}
            {typed && run.hints > 1 && reading && (
              <>
                , começa com <span lang="ja">{[...reading].slice(0, run.hints - 1).join("")}</span>
              </>
            )}
          </p>
        )}
        {!answer && run.retry && (
          <p role="status" className="text-base text-warning-text">
            A palavra é essa, mas a frase pede outra forma. Tente de novo.
          </p>
        )}
      </div>

      {answer ? (
        <div
          role="status"
          className={cn(
            "flex flex-col justify-between gap-4 rounded-card border p-5 sm:flex-row sm:items-center",
            answer.correct ? "border-success-text bg-success-soft" : "border-danger-text bg-danger-soft",
          )}
        >
          <div className="flex min-w-0 flex-1 items-start gap-3">
            {answer.correct ? (
              <CircleCheck aria-hidden="true" className="mt-1 size-5 shrink-0 text-success-text" />
            ) : (
              <CircleX aria-hidden="true" className="mt-1 size-5 shrink-0 text-danger-text" />
            )}
            <div className="flex min-w-0 flex-col gap-1">
              <p className="font-semibold text-ink">
                {answer.correct ? (
                  <>
                    Certo{answer.points > 0 && <span className="font-normal text-ink-soft">, +{answer.points} pontos</span>}
                  </>
                ) : (
                  <>
                    Você respondeu <span lang="ja">{answer.given}</span>
                  </>
                )}
              </p>
              {slip && (
                <p className="text-base text-ink">
                  <span lang="ja">{reading}</span> se digita <span className="font-mono">{slip}</span>
                </p>
              )}
              <p className="text-base text-ink-soft">
                <span lang="ja" className="text-ink">
                  {displayForm(card.word)}
                </span>
                {displayForm(card.word) !== card.word.r && <span lang="ja"> ({card.word.r})</span>}: {card.word.g}
              </p>
            </div>
          </div>
          {!timed && (
            <Button ref={nextButton} onClick={next}>
              Continuar
              <ArrowRight aria-hidden="true" />
            </Button>
          )}
        </div>
      ) : typed ? (
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" form="resposta" disabled={!input.trim()}>
            Conferir
          </Button>
          <HintButton onClick={() => dispatch({ type: "hint" })} onDone={() => field.current?.focus()} />
          <p className="text-sm text-ink-muted">Digite em romaji ou com o IME do sistema.</p>
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          <div className="grid gap-3 sm:grid-cols-2">
            {card.choices.map((choice, index) => (
              <Button
                key={choice}
                variant="secondary"
                size="lg"
                className="justify-start gap-3"
                // Contra o relógio, dois cliques seguidos no mesmo lugar podem ser duas respostas.
                onClick={(event) => (!timed && isSecondClick(event)) || submit(choice)}
              >
                <Kbd aria-hidden="true">{index + 1}</Kbd>
                <span lang="ja" className="text-lead">
                  {choice}
                </span>
              </Button>
            ))}
          </div>
          {!timed && <HintButton onClick={() => dispatch({ type: "hint" })} disabled={run.hints > 0} />}
        </div>
      )}

      <WordDialog wordId={openWord} corpus={corpus} onClose={() => setOpenWord(null)} />
    </section>
  );
}

function HintButton({ onClick, onDone, disabled }: { onClick: () => void; onDone?: () => void; disabled?: boolean }) {
  return (
    <Button
      variant="ghost"
      disabled={disabled}
      className="w-fit"
      onClick={() => {
        onClick();
        onDone?.();
      }}
    >
      <Lightbulb aria-hidden="true" />
      Dica
    </Button>
  );
}
