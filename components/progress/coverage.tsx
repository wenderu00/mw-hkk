"use client";

import { useEffect, useState } from "react";
import { LoadError } from "@/components/app/load-error";
import { Card } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { loadUses } from "@/lib/data/corpus";
import type { WordUses } from "@/lib/data/types";
import type { WordProgress } from "@/lib/db";
import { coverageRows } from "@/lib/progress";

/** Arredonda para baixo: 95% só aparece quando chegou lá. */
const percentText = (percent: number) => (percent > 0 && percent < 1 ? "menos de 1%" : `${Math.floor(percent)}%`);

/** Quanto das frases de cada nível a pessoa já lê, pelas palavras que deve lembrar hoje. */
export function Coverage({ words, today }: { words: readonly WordProgress[]; today: string }) {
  const [uses, setUses] = useState<WordUses>();
  const [error, setError] = useState<string>();
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let current = true;
    loadUses()
      .then((loaded) => {
        if (!current) return;
        setUses(loaded);
        setError(undefined);
      })
      .catch((reason: unknown) => current && setError(reason instanceof Error ? reason.message : String(reason)));
    return () => {
      current = false;
    };
  }, [attempt]);

  if (error) return <LoadError message={error} onRetry={() => setAttempt((count) => count + 1)} />;
  const rows = uses && coverageRows(words, uses, today);
  return (
    <Card className="gap-5 p-5">
      <div className="flex flex-col gap-1">
        <h2 className="text-base font-medium text-ink">Cobertura de leitura</h2>
        <p className="text-sm text-ink-soft">De cada 100 palavras nas frases do nível, quantas você deve lembrar hoje. Só conta o que você estudou aqui.</p>
      </div>
      <ul className="flex min-h-44 flex-col justify-between gap-4">
        {rows?.map(({ level, percent }) => (
          <li key={level}>
            <Progress label={`N${level}`} value={percent} showValue valueText={percentText(percent)} />
          </li>
        ))}
      </ul>
      <p className="text-sm text-ink-muted">Estudos apontam que, com 95% a 98% das palavras, dá para entender bem um texto sem ajuda.</p>
    </Card>
  );
}
