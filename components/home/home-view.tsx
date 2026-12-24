"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { ArrowRight } from "lucide-react";
import NextLink from "next/link";
import { PageSkeleton } from "@/components/app/page-skeleton";
import { LevelPicker } from "@/components/study/level-picker";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { Progress } from "@/components/ui/progress";
import { SectionTitle } from "@/components/ui/section-title";
import { StatCard } from "@/components/ui/stat-card";
import { LEVELS } from "@/lib/data/types";
import { relativeDay } from "@/lib/dates";
import { readProgress, useDay, useSettings, useToday } from "@/lib/hooks";
import { saveSettings } from "@/lib/settings";
import { kpm } from "@/lib/stats";
import meta from "@/public/data/meta.json";

const count = (amount: number, one: string, many: string) => `${amount} ${amount === 1 ? one : many}`;

function describeQueue(due: number, newLeft: number, unseen: number, next?: string) {
  const reviews = count(due, "revisão", "revisões");
  const fresh = count(newLeft, "palavra nova", "palavras novas");
  if (due && newLeft) return `${reviews} para hoje e até ${fresh}.`;
  if (due) return `${reviews} para hoje.`;
  if (newLeft) return `Sem revisões pendentes. Ainda cabem ${fresh} hoje.`;
  const rest = next ? `Tudo em dia. Próxima revisão ${next}.` : "Tudo em dia.";
  return unseen ? rest : `${rest} Você já viu todas as palavras dos níveis marcados. Marque outro em Estudar.`;
}

export function HomeView() {
  const settings = useSettings();
  const today = useToday();
  const date = useDay();
  const words = useLiveQuery(async () => {
    const all = await readProgress();
    const later = all.flatMap((item) => (item.due > date ? [item.due] : [])).sort();
    return {
      due: all.length - later.length,
      studied: all.filter((item) => item.lastAt > 0).length,
      next: later[0] && relativeDay(date, later[0]),
      inLevel: new Map(LEVELS.map((level) => [level, all.filter((item) => item.level === level).length])),
      byLevel: new Map(LEVELS.map((level) => [level, all.filter((item) => item.level === level && item.lastAt > 0).length])),
    };
  }, [date]);
  if (!settings || !today || !words) return <PageSkeleton />;

  const beginner = words.studied === 0;
  const reviews = today.day?.reviews ?? 0;
  const unseen = settings.levels.reduce((sum, level) => sum + Math.max(0, meta.levels[`n${level}`].items - (words.inLevel.get(level) ?? 0)), 0);
  const newLeft = Math.min(unseen, Math.max(0, settings.newPerDay - (today.day?.newWords ?? 0)));
  const goal = Math.min(100, Math.round((reviews / settings.dailyGoal) * 100));
  const typed = today.day?.kana ?? 0;

  return (
    <div className="flex flex-col gap-10">
      <PageHeader
        title={beginner ? "Aprenda japonês por frases" : goal >= 100 ? "Meta de hoje cumprida" : "O que estudar hoje"}
        description={
          beginner
            ? "Complete frases reais com a palavra que falta e treine a digitação das mesmas palavras. O progresso fica salvo neste navegador."
            : undefined
        }
      />

      {beginner && (
        <Card className="md:flex-row md:items-center md:justify-between">
          <CardHeader>
            <CardTitle as="h2">Escolha seu nível</CardTitle>
            <CardDescription>N5 é o começo e N1 é o avançado. Dá para mudar quando quiser.</CardDescription>
          </CardHeader>
          <LevelPicker value={settings.levels} onChange={(levels) => void saveSettings({ levels })} />
        </Card>
      )}

      <div className="grid gap-6 lg:grid-cols-5">
        <Card className="border-accent-line lg:col-span-3">
          <CardHeader>
            <CardTitle as="h2" className="text-display-md">
              Frases
            </CardTitle>
            <CardDescription>
              {beginner ? "Cada sessão apresenta palavras novas do seu nível em frases reais." : describeQueue(words.due, newLeft, unseen, words.next)}
            </CardDescription>
          </CardHeader>
          <CardFooter className="mt-auto">
            <Button asChild size="lg">
              {beginner || words.due > 0 || newLeft > 0 ? (
                <NextLink href="/estudar?iniciar=revisao">
                  Começar
                  <ArrowRight aria-hidden="true" />
                </NextLink>
              ) : (
                <NextLink href="/estudar">Ver outros treinos</NextLink>
              )}
            </Button>
          </CardFooter>
        </Card>
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle as="h2" className="text-display-md">
              Digitação
            </CardTitle>
            <CardDescription>
              {words.studied >= 3 ? "Digite as palavras que você está aprendendo." : "Comece pelas vogais ou vá direto para palavras do seu nível."}
            </CardDescription>
          </CardHeader>
          <CardFooter className="mt-auto">
            <Button asChild size="lg" variant="secondary">
              <NextLink href={words.studied >= 3 ? "/digitar?treino=minhas" : "/digitar"}>Treinar</NextLink>
            </Button>
          </CardFooter>
        </Card>
      </div>

      {!beginner && (
        <div className="grid gap-4 sm:grid-cols-3">
          <StatCard label="Meta do dia" value={`${reviews}/${settings.dailyGoal}`} progress={goal} progressLabel="Meta de frases do dia" detail="frases respondidas" />
          <StatCard label="Sequência" value={`${today.streak} ${today.streak === 1 ? "dia" : "dias"}`} detail="de estudo sem falhar" />
          <StatCard label="Digitadas hoje" value={typed} detail={typed ? `sílabas, a ${kpm(typed, today.day!.typingMs)} kana por minuto` : "sílabas"} />
        </div>
      )}

      {!beginner && (
        <section className="flex flex-col gap-5">
          <SectionTitle size="sm">Palavras estudadas</SectionTitle>
          <ul className="flex flex-col gap-4">
            {settings.levels.map((level) => {
              const done = words.byLevel.get(level) ?? 0;
              const total = meta.levels[`n${level}`].items;
              return (
                <li key={level}>
                  <Progress label={`N${level}`} value={done} max={total} showValue valueText={`${done} de ${total}`} />
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}
