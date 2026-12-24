"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { useSearchParams } from "next/navigation";
import { useEffect, useEffectEvent, useLayoutEffect, useState, useSyncExternalStore } from "react";
import { loadDictionary, loadLevels, type Dictionary, type LevelCorpus } from "@/lib/data/corpus";
import type { Level } from "@/lib/data/types";
import { dayKey } from "@/lib/dates";
import { db } from "@/lib/db";
import { readSettings } from "@/lib/settings";
import { streakOf } from "@/lib/stats";

/** Preferências salvas, ou undefined enquanto o banco abre. */
export const useSettings = () => useLiveQuery(readSettings);

/** Um temporizador até a meia-noite atrasaria com o computador suspenso, então a data é conferida a cada minuto. */
function subscribeDay(onChange: () => void) {
  const timer = setInterval(onChange, 60_000);
  document.addEventListener("visibilitychange", onChange);
  return () => {
    clearInterval(timer);
    document.removeEventListener("visibilitychange", onChange);
  };
}

/** O dia de hoje. Uma consulta que depende da data depende dele: à meia-noite, a tela aberta muda junto. */
export const useDay = () => useSyncExternalStore(subscribeDay, () => dayKey(), () => "");

/**
 * Treino pedido pelo endereço, como /estudar?iniciar=revisao. O Next mantém a página montada entre uma visita
 * e outra, então o pedido vale a cada chegada. Ele sai do endereço para não valer de novo ao recarregar.
 *
 * Na chegada, o que a tela tem do banco ainda é da visita anterior: quem atende lê os dados de novo.
 */
export function useRequest(name: string, onRequest: (value: string) => void) {
  const value = useSearchParams().get(name);
  const serve = useEffectEvent(onRequest);
  useLayoutEffect(() => {
    if (value === null) return;
    window.history.replaceState(null, "", window.location.pathname);
    serve(value);
  }, [value]);
}

export type Corpus = { dictionary: Dictionary; corpora: LevelCorpus[] };
type CorpusState = { key: string; corpus?: Corpus; error?: string };

export async function loadCorpus(levels: readonly Level[]): Promise<Corpus> {
  const [dictionary, corpora] = await Promise.all([loadDictionary(), loadLevels(levels)]);
  return { dictionary, corpora };
}

/**
 * Dicionário e frases dos níveis pedidos. Enquanto um nível novo carrega, o corpus anterior continua
 * valendo: trocar por undefined desmontaria uma sessão em andamento.
 */
export function useCorpus(levels: readonly Level[] | undefined) {
  const key = levels?.join(",") ?? "";
  const [state, setState] = useState<CorpusState>({ key: "" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!key) return;
    let current = true;
    loadCorpus(key.split(",").map(Number) as Level[])
      .then((corpus) => current && setState({ key, corpus }))
      .catch((error: unknown) => {
        if (!current) return;
        setState((previous) => ({ ...previous, key, error: error instanceof Error ? error.message : String(error) }));
      });
    return () => {
      current = false;
    };
  }, [key, attempt]);

  return {
    corpus: state.corpus,
    /** O corpus ainda é o dos níveis de antes. */
    loading: state.key !== key,
    error: state.key === key ? state.error : undefined,
    retry: () => setAttempt((count) => count + 1),
  };
}

/**
 * Progresso das palavras que o dicionário tem. Uma que saiu dos dados não poderia ser revisada e ficaria
 * pendente para sempre. Sem rede para o dicionário, valem todas.
 */
export async function readProgress() {
  const rows = await db.words.toArray();
  const dictionary = rows.length ? await loadDictionary().catch(() => undefined) : undefined;
  return dictionary ? rows.filter((row) => dictionary.has(row.id)) : rows;
}

/** Resumo do dia para o cabeçalho e o início. */
export function useToday() {
  const today = useDay();
  return useLiveQuery(async () => {
    const days = await db.days.toArray();
    return { day: days.find((day) => day.date === today), streak: streakOf(days, today), days };
  }, [today]);
}
