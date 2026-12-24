"use client";

import { useEffect, useRef, useState } from "react";
import { WordDialog } from "@/components/app/word-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { SectionTitle } from "@/components/ui/section-title";
import { StatCard } from "@/components/ui/stat-card";
import type { Word } from "@/lib/data/types";
import { displayForm } from "@/lib/data/words";
import type { Corpus } from "@/lib/hooks";
import { accuracy, kpm, type KanaTally } from "@/lib/stats";
import { isRanked } from "@/lib/typing/round";

export type RoundReport = {
  title: string;
  kana: number;
  ms: number;
  hits: number;
  misses: number;
  tally: KanaTally;
  /** Palavras que foram para a revisão de hoje. */
  queued: Word[];
  /** Melhor velocidade anterior nesta lição, em kana por minuto. */
  best?: number;
};

export type RoundSummaryProps = { report: RoundReport; corpus: Corpus; onAgain: () => void; onNext?: () => void; onLeave: () => void };

export function RoundSummary({ report, corpus, onAgain, onNext, onLeave }: RoundSummaryProps) {
  const [openWord, setOpenWord] = useState<number | null>(null);
  const header = useRef<HTMLElement>(null);
  // O foco vai para o resultado: num botão, um Enter ou espaço do último texto começaria outra rodada.
  useEffect(() => header.current?.focus(), []);
  const speed = kpm(report.kana, report.ms);
  const precision = accuracy(report.hits, report.misses);
  const missed = [...report.tally]
    .filter(([, stat]) => stat.misses > 0)
    .sort((a, b) => b[1].misses - a[1].misses)
    .slice(0, 8);
  const faster = report.best !== undefined && isRanked(report) && speed > report.best;

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-8">
      <PageHeader
        ref={header}
        tabIndex={-1}
        className="outline-none"
        kicker={report.title}
        title={report.misses === 0 && report.queued.length === 0 ? "Rodada sem erros" : "Rodada concluída"}
        description={precision < 90 && report.misses > 0 ? "Vá mais devagar na próxima: a velocidade vem depois da precisão." : undefined}
        actions={
          <>
            <Button variant="secondary" onClick={onLeave}>
              Voltar
            </Button>
            <Button variant={onNext ? "secondary" : "primary"} onClick={onAgain}>
              Repetir
            </Button>
            {onNext && <Button onClick={onNext}>Próxima lição</Button>}
          </>
        }
      />
      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard
          label="Velocidade"
          value={speed}
          detail={faster ? `kana por minuto, antes ${report.best}` : "kana por minuto"}
          change={faster ? "recorde" : undefined}
          trend="up"
          tone="success"
        />
        <StatCard label="Precisão" value={`${precision}%`} detail={`${report.misses} ${report.misses === 1 ? "erro" : "erros"}`} />
        <StatCard label="Sílabas" value={report.kana} />
      </div>
      {missed.length > 0 && (
        <section className="flex flex-col gap-4">
          <SectionTitle size="sm">Onde você errou</SectionTitle>
          <ul className="flex flex-wrap gap-2">
            {missed.map(([kana, stat]) => (
              <li key={kana}>
                <Badge tone="danger">
                  <span lang="ja">{kana}</span> {stat.misses}×
                </Badge>
              </li>
            ))}
          </ul>
        </section>
      )}
      {report.queued.length > 0 && (
        <section className="flex flex-col gap-4">
          <SectionTitle size="sm">Foram para a revisão de hoje</SectionTitle>
          <ul className="flex flex-wrap gap-2">
            {report.queued.map((word) => (
              <li key={word.i}>
                <Button variant="secondary" size="sm" lang="ja" onClick={() => setOpenWord(word.i)}>
                  {displayForm(word)}
                </Button>
              </li>
            ))}
          </ul>
        </section>
      )}
      <WordDialog wordId={openWord} corpus={corpus} onClose={() => setOpenWord(null)} />
    </div>
  );
}
