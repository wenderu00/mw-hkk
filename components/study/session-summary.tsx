"use client";

import { useEffect, useRef, useState } from "react";
import { SentenceText } from "@/components/app/jp-text";
import { WordDialog } from "@/components/app/word-dialog";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { SectionTitle } from "@/components/ui/section-title";
import { StatCard } from "@/components/ui/stat-card";
import type { Run } from "@/lib/cloze/run";
import { displayForm, shortGloss } from "@/lib/data/words";
import type { Corpus } from "@/lib/hooks";
import { accuracy } from "@/lib/stats";

export type SessionSummaryProps = {
  run: Run;
  corpus: Corpus;
  /** Recorde anterior de respostas certas, no modo contra o relógio. */
  record?: number;
  timed: boolean;
  /** Ausente quando não há mais nada para fazer neste modo hoje. */
  onAgain?: () => void;
  onLeave: () => void;
};

export function SessionSummary({ run, corpus, record, timed, onAgain, onLeave }: SessionSummaryProps) {
  const [openWord, setOpenWord] = useState<number | null>(null);
  const header = useRef<HTMLElement>(null);
  // O foco vai para o resultado: num botão, um Enter repetido da última frase começaria outra rodada.
  useEffect(() => header.current?.focus(), []);
  const correct = run.results.filter((result) => result.correct).length;
  const missed = run.results.filter((result) => !result.correct);
  // Num treino de gramática, o que se revê é a frase: o verbete de は não ensina onde usar は.
  const grammar = !timed && !run.results[0]?.card.tracked;
  const words = grammar ? [] : [...new Map(missed.map(({ card }) => [card.word.i, card.word])).values()];
  const newRecord = timed && correct > (record ?? 0);

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-8">
      <PageHeader
        ref={header}
        tabIndex={-1}
        className="outline-none"
        kicker={newRecord ? "novo recorde" : undefined}
        title={timed ? `${correct} ${correct === 1 ? "certa" : "certas"} no tempo` : "Sessão concluída"}
        description={
          timed && record !== undefined && !newRecord
            ? `Seu recorde continua em ${record}.`
            : words.length && !timed
              ? "As palavras erradas voltam na próxima revisão."
              : undefined
        }
        actions={
          <>
            <Button variant={onAgain ? "secondary" : "primary"} onClick={onLeave}>
              Voltar
            </Button>
            {onAgain && <Button onClick={onAgain}>Mais uma rodada</Button>}
          </>
        }
      />
      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label="Acerto" value={`${accuracy(correct, missed.length)}%`} detail={`${correct} de ${run.results.length}`} />
        <StatCard label="Pontos" value={run.points} />
        <StatCard label="Maior sequência" value={run.bestCombo} />
      </div>
      {words.length > 0 && (
        <section className="flex flex-col gap-4">
          <SectionTitle size="sm">Para rever</SectionTitle>
          {timed && <p className="text-base text-ink-soft">Este treino não muda a sua agenda. Abra uma palavra para revisar hoje.</p>}
          <ul className="flex flex-col divide-y divide-line border-y border-line">
            {words.map((word) => (
              <li key={word.i}>
                <button
                  type="button"
                  onClick={() => setOpenWord(word.i)}
                  className="flex w-full cursor-pointer flex-wrap items-baseline gap-x-4 gap-y-1 py-3 text-left transition-colors duration-base hover:bg-surface"
                >
                  <span lang="ja" className="text-lead text-ink">
                    {displayForm(word)}
                  </span>
                  {displayForm(word) !== word.r && (
                    <span lang="ja" className="text-sm text-ink-muted">
                      {word.r}
                    </span>
                  )}
                  <span className="ml-auto text-sm text-ink-soft">{shortGloss(word)}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {grammar && missed.length > 0 && (
        <section className="flex flex-col gap-4">
          <SectionTitle size="sm">Para rever</SectionTitle>
          <ul className="flex flex-col divide-y divide-line border-y border-line">
            {missed.map(({ card }) => (
              <li key={card.key} className="py-3">
                <SentenceText
                  tokens={card.sentence.t}
                  furigana
                  target={card.target}
                  blank={<strong className="font-medium text-accent-text">{card.sentence.t[card.target]![0]}</strong>}
                  className="text-lead"
                />
                <p className="text-sm text-ink-soft">{card.sentence.pt}</p>
              </li>
            ))}
          </ul>
        </section>
      )}
      <WordDialog wordId={openWord} corpus={corpus} onClose={() => setOpenWord(null)} />
    </div>
  );
}
