"use client";

import { useLiveQuery } from "dexie-react-hooks";
import NextLink from "next/link";
import { useState, type ReactNode } from "react";
import { LoadError } from "@/components/app/load-error";
import { PageSkeleton } from "@/components/app/page-skeleton";
import { WordDialog } from "@/components/app/word-dialog";
import { Coverage } from "@/components/progress/coverage";
import { Heatmap } from "@/components/progress/heatmap";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Chart } from "@/components/ui/chart";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { SectionTitle } from "@/components/ui/section-title";
import { StatCard } from "@/components/ui/stat-card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { displayForm, shortGloss } from "@/lib/data/words";
import { addDays } from "@/lib/dates";
import { db } from "@/lib/db";
import { readProgress, useCorpus, useDay, useSettings } from "@/lib/hooks";
import { forecast, heatmap, levelRows, speedByDay } from "@/lib/progress";
import { stageOf } from "@/lib/srs";
import { accuracy, hardWords, streakOf } from "@/lib/stats";
import { weakKana } from "@/lib/typing/lessons";

const WEEKS = 45;
const integer = new Intl.NumberFormat("pt-BR");

const useProgress = () =>
  useLiveQuery(async () => {
    const [words, days, rounds, kana] = await Promise.all([readProgress(), db.days.toArray(), db.rounds.toArray(), db.kana.toArray()]);
    return { words, days, rounds, kana };
  });

export function ProgressView() {
  const data = useProgress();
  const today = useDay();
  const settings = useSettings();
  const { corpus, error, retry } = useCorpus(settings?.levels);
  const [openWord, setOpenWord] = useState<number | null>(null);

  if (!data) return <PageSkeleton />;
  if (!data.days.length) {
    return (
      <div className="flex flex-col gap-10">
        <PageHeader title="Progresso" />
        <EmptyState
          decorated
          title="Seu progresso começa na primeira frase"
          description="Depois de uma sessão de estudo ou de digitação, os números aparecem aqui."
          actions={
            <>
              <Button asChild>
                <NextLink href="/estudar?iniciar=revisao">Estudar agora</NextLink>
              </Button>
              <Button asChild variant="secondary">
                <NextLink href="/digitar">Treinar digitação</NextLink>
              </Button>
            </>
          }
        />
      </div>
    );
  }

  const { words, days, rounds, kana } = data;
  const streak = streakOf(days, today);
  const studied = words.filter((item) => item.lastAt > 0);
  const mastered = studied.filter((item) => stageOf(item) === "dominada").length;
  const recent = days.filter((day) => day.date > addDays(today, -30));
  const reviews = recent.reduce((sum, day) => sum + day.reviews, 0);
  const correct = recent.reduce((sum, day) => sum + day.correct, 0);
  const speeds = speedByDay(rounds);
  const weak = weakKana(kana, 10);
  const hard = hardWords(words);

  return (
    <div className="flex flex-col gap-10">
      <PageHeader title="Progresso" />
      {error && <LoadError message={error} onRetry={retry} />}

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard label="Sequência" value={`${streak} ${streak === 1 ? "dia" : "dias"}`} detail={`${days.length} ${days.length === 1 ? "dia" : "dias"} de estudo no total`} />
        <StatCard label="Palavras" value={integer.format(studied.length)} detail={`${integer.format(mastered)} dominadas`} />
        <StatCard label="Acerto em 30 dias" value={reviews ? `${accuracy(correct, reviews - correct)}%` : "–"} detail={`${integer.format(reviews)} respostas`} />
        <StatCard label="Pontos" value={integer.format(days.reduce((sum, day) => sum + day.points, 0))} detail={`${integer.format(days.reduce((sum, day) => sum + day.kana, 0))} sílabas digitadas`} />
      </div>

      <Heatmap weeks={heatmap(days, today, WEEKS)} />

      <Coverage words={words} today={today} />

      <div className="grid gap-6 lg:grid-cols-2">
        <Panel>
          <Chart
            kind="bar"
            stacked
            title="Palavras por nível"
            description="Dominada é a palavra com revisão a 21 dias ou mais."
            data={levelRows(words)}
            categoryKey="Nível"
            series={[
              { key: "dominadas", label: "Dominadas" },
              { key: "aprendendo", label: "Aprendendo" },
            ]}
          />
        </Panel>
        <Panel>
          <Chart kind="bar" title="Próximas revisões" data={forecast(words, today)} categoryKey="Dia" series={[{ key: "revisoes", label: "Revisões" }]} />
        </Panel>
      </div>

      {speeds.length === 1 && (
        <StatCard
          label="Velocidade de digitação"
          value={speeds[0]!.velocidade}
          detail="kana por minuto. O gráfico aparece no segundo dia de treino."
        />
      )}
      {speeds.length > 1 && (
        <Panel>
          <Chart
            kind="line"
            title="Velocidade de digitação"
            description="Média de cada dia com treino."
            data={speeds}
            categoryKey="Dia"
            unit="kana/min"
            series={[{ key: "velocidade", label: "Kana por minuto" }]}
          />
        </Panel>
      )}

      {weak.length > 0 && (
        <section className="flex flex-col gap-5">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <SectionTitle size="sm">Sílabas difíceis</SectionTitle>
            <Button asChild variant="secondary" size="sm">
              <NextLink href="/digitar?treino=fracas">Treinar estas sílabas</NextLink>
            </Button>
          </div>
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            {weak.map((stat) => (
              <li key={stat.kana} className="flex items-baseline justify-between gap-2 rounded-control border border-line bg-surface px-4 py-3">
                <span lang="ja" className="text-lead text-ink">
                  {stat.kana}
                </span>
                <span className="font-mono text-mono-xs text-ink-muted">{accuracy(stat.hits, stat.misses)}%</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {hard.length > 0 && corpus && (
        <section className="flex flex-col gap-5">
          <SectionTitle size="sm">Palavras que mais escapam</SectionTitle>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead scope="col">Palavra</TableHead>
                <TableHead scope="col">Significado</TableHead>
                <TableHead scope="col" className="text-right">
                  Erros
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {hard.map((item) => {
                const word = corpus.dictionary.get(item.id);
                if (!word) return null;
                return (
                  <TableRow key={item.id}>
                    <TableCell>
                      <button
                        type="button"
                        lang="ja"
                        onClick={() => setOpenWord(word.i)}
                        className="cursor-pointer rounded-mark text-lead whitespace-nowrap text-ink underline decoration-line-control decoration-dotted underline-offset-4 hover:text-accent-text"
                      >
                        {displayForm(word)}
                      </button>
                    </TableCell>
                    <TableCell>{shortGloss(word)}</TableCell>
                    <TableCell className="text-right font-mono text-mono-sm whitespace-nowrap">
                      {item.wrong} de {item.wrong + item.correct}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
          <WordDialog wordId={openWord} corpus={corpus} onClose={() => setOpenWord(null)} />
        </section>
      )}
    </div>
  );
}

const Panel = ({ children }: { children: ReactNode }) => <Card className="min-w-0 p-5">{children}</Card>;
