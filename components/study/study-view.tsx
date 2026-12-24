"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { FileText, Languages, Repeat, Timer, Trash2, Wand } from "lucide-react";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { ControlGroup } from "@/components/app/control-group";
import { LoadError } from "@/components/app/load-error";
import { PageSkeleton } from "@/components/app/page-skeleton";
import { isSecondClick } from "@/components/app/second-click";
import { warnUnsaved } from "@/components/app/warn-unsaved";
import { ClozeSession } from "@/components/study/cloze-session";
import { ImportDialog } from "@/components/study/import-dialog";
import { LevelPicker } from "@/components/study/level-picker";
import { SessionSummary } from "@/components/study/session-summary";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { IconButton } from "@/components/ui/icon-button";
import { PageHeader } from "@/components/ui/page-header";
import { SectionTitle } from "@/components/ui/section-title";
import { toast } from "@/components/ui/toast";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import type { Run } from "@/lib/cloze/run";
import { buildConjugation, buildFromText, buildParticles, buildReview, buildSprint, freshWords, type ClozeCard } from "@/lib/cloze/session";
import { LEVELS } from "@/lib/data/types";
import { dayKey } from "@/lib/dates";
import { db, type CustomText } from "@/lib/db";
import { loadCorpus, readProgress, useCorpus, useDay, useRequest, useSettings, type Corpus } from "@/lib/hooks";
import { readSettings, saveSettings, type AnswerMode, type Settings } from "@/lib/settings";
import { keepProgress } from "@/lib/storage";

const SPRINT_SECONDS = 60;
/** Duas por segundo é mais do que alguém responde: as frases não acabam antes do tempo. */
const SPRINT_CARDS = SPRINT_SECONDS * 2;
const RECORD_KEY = "recorde-frases";
/** Palavras além do limite do dia, para quem terminou tudo e quer continuar. */
const EXTRA_WORDS = 10;

type Mode = "revisao" | "particulas" | "conjugacao" | "relogio" | { text: CustomText };

type Stage =
  | { name: "inicio" }
  | { name: "preparando" }
  | { name: "sessao"; mode: Mode; cards: ClozeCard[]; round: number }
  | { name: "resumo"; mode: Mode; run: Run; record?: number };

/** O que há para estudar no dia, e em que níveis estão as palavras em andamento. */
async function readStudy(today: string) {
  const [progress, day, texts] = await Promise.all([readProgress(), db.days.get(today), db.texts.orderBy("createdAt").reverse().toArray()]);
  return { progress, due: progress.filter((item) => item.due <= today).length, newToday: day?.newWords ?? 0, texts, today };
}
type StudyState = Awaited<ReturnType<typeof readStudy>>;

/** As revisões podem ter palavras de um nível que a pessoa já desmarcou, então ele carrega junto. */
const levelsInUse = (settings: Settings, study: StudyState) =>
  LEVELS.filter((level) => settings.levels.includes(level) || study.progress.some((item) => item.level === level));

/** Tudo de que uma sessão precisa para ser montada. */
type Desk = { settings: Settings; study: StudyState; corpus: Corpus };

async function readDesk(): Promise<Desk> {
  const [settings, study] = await Promise.all([readSettings(), readStudy(dayKey())]);
  return { settings, study, corpus: await loadCorpus(levelsInUse(settings, study)) };
}

/** Palavras novas que ainda cabem hoje, e quantas sobram para quem quiser passar do limite. */
function planOf({ settings, study, corpus }: Desk) {
  const unseen = freshWords({ progress: study.progress, levels: settings.levels, ...corpus }).length;
  const newLeft = Math.min(unseen, Math.max(0, settings.newPerDay - study.newToday));
  return { newLeft, extra: Math.min(EXTRA_WORDS, unseen), nothingDue: study.due === 0 && newLeft === 0 };
}

/** Título e explicação do cartão principal. `waiting` diz por que faltam palavras de um nível marcado. */
function describeReview({ nothingDue, extra }: ReturnType<typeof planOf>, waiting: string | undefined) {
  if (!nothingDue) return ["Revisão de hoje", "Palavras no dia de revisar, misturadas com as novas do seu nível."];
  if (extra) {
    const title = `Aprender mais ${extra} ${extra === 1 ? "palavra" : "palavras"}`;
    return [title, "O estudo de hoje está completo. Volte amanhã, treine nos modos abaixo ou siga com palavras novas."];
  }
  if (waiting) return ["Revisão de hoje", waiting];
  return ["Nível completo", "Você já viu todas as palavras dos níveis marcados. Marque outro nível acima para continuar."];
}

function cardsFor(mode: Mode, desk: Desk, newLeft = planOf(desk).newLeft): ClozeCard[] {
  const { settings, study, corpus } = desk;
  const { dictionary, corpora } = corpus;
  const { levels, sessionSize: size } = settings;
  const { progress, today } = study;
  const chosen = corpora.filter((item) => levels.includes(item.level));
  if (mode === "revisao") return buildReview({ progress, corpora, levels, dictionary, today, size, newLeft });
  if (mode === "particulas") return buildParticles({ corpora: chosen, dictionary, size });
  if (mode === "conjugacao") return buildConjugation({ corpora: chosen, dictionary, size });
  if (mode === "relogio") return buildSprint({ progress, corpora, levels, dictionary, size: SPRINT_CARDS });
  return buildFromText(mode.text, corpora, dictionary);
}

/** Guarda o resultado que passa do recorde e devolve o recorde de antes. */
async function saveRecord(correct: number) {
  const record = (await db.kv.get(RECORD_KEY))?.value as number | undefined;
  if (correct > (record ?? 0)) await db.kv.put({ key: RECORD_KEY, value: correct });
  return record;
}

export function StudyView() {
  const settings = useSettings();
  const today = useDay();
  const study = useLiveQuery(() => readStudy(today), [today]);
  const { corpus, loading, error, retry } = useCorpus(settings && study && levelsInUse(settings, study));

  const failure = error && <LoadError message={error} onRetry={retry} />;
  if (!settings || !study || !corpus) return failure || <PageSkeleton />;
  return <StudyDesk desk={{ settings, study, corpus }} loading={loading} notice={failure} />;
}

function StudyDesk({ desk, loading, notice }: { desk: Desk; loading: boolean; notice?: ReactNode }) {
  const { settings, study, corpus } = desk;
  const plan = planOf(desk);
  const { newLeft, extra, nothingDue } = plan;
  const allSeen = nothingDue && extra === 0;
  const missing = settings.levels.some((level) => !corpus.corpora.some((item) => item.level === level));
  const waiting = !missing ? undefined : loading ? "As palavras do nível ainda estão carregando." : "As palavras do nível não carregaram.";
  const [title, hint] = describeReview(plan, waiting);
  const [stage, setStage] = useState<Stage>({ name: "inicio" });
  const [importing, setImporting] = useState(false);

  function start(mode: Mode, cards: ClozeCard[]) {
    if (!cards.length) {
      toast({
        title: "Nada para estudar neste modo agora",
        description: waiting ?? "Escolha outro nível ou aumente as palavras novas por dia nos Ajustes.",
      });
      setStage({ name: "inicio" });
      return;
    }
    setStage((current) => ({ name: "sessao", mode, cards, round: current.name === "sessao" ? current.round + 1 : 0 }));
  }

  useRequest("iniciar", async (value) => {
    if (value !== "revisao") return;
    setStage({ name: "preparando" });
    try {
      start("revisao", cardsFor("revisao", await readDesk()));
    } catch (error) {
      // A tela inicial já mostra o aviso com "Tentar de novo".
      console.error(error);
      setStage({ name: "inicio" });
    }
  });

  const leave = useCallback(() => setStage({ name: "inicio" }), []);

  // Quem sai pelo menu e volta a Estudar quer começar de novo, não reler o resumo. Uma sessão aberta continua.
  useEffect(() => () => setStage((current) => (current.name === "resumo" ? { name: "inicio" } : current)), []);

  const mode = stage.name === "sessao" ? stage.mode : undefined;
  const finish = useCallback(
    async (run: Run) => {
      if (!mode) return;
      if (!run.results.length) return leave();
      let record: number | undefined;
      try {
        if (mode === "relogio") record = await saveRecord(run.results.filter((result) => result.correct).length);
      } catch (error) {
        warnUnsaved(error);
      }
      setStage({ name: "resumo", mode, run, record });
      void keepProgress();
    },
    [mode, leave],
  );

  if (stage.name === "preparando") return <PageSkeleton />;

  if (stage.name === "sessao") {
    return (
      <ClozeSession
        key={stage.round}
        cards={stage.cards}
        corpus={corpus}
        settings={settings}
        // O relógio mede reconhecimento. Uma partícula digitada poderia estar certa e não ser a da frase.
        answerMode={stage.mode === "relogio" || stage.mode === "particulas" ? "escolha" : settings.answerMode}
        seconds={stage.mode === "relogio" ? SPRINT_SECONDS : undefined}
        source={typeof stage.mode === "object" ? "texto" : "cloze"}
        onFinish={finish}
        onLeave={leave}
      />
    );
  }
  if (stage.name === "resumo") {
    return (
      <SessionSummary
        run={stage.run}
        corpus={corpus}
        timed={stage.mode === "relogio"}
        record={stage.record}
        // Sem revisão nem palavra nova no limite do dia, passar dele é uma escolha para a tela inicial.
        onAgain={stage.mode === "revisao" && nothingDue ? undefined : () => start(stage.mode, cardsFor(stage.mode, desk))}
        onLeave={leave}
      />
    );
  }

  return (
    <div className="flex flex-col gap-10">
      <PageHeader title="Estudar" description="Complete a frase com a palavra que falta. Cada palavra volta em outra frase, no dia certo para não esquecer." />
      {notice}

      <div className="flex flex-wrap gap-x-10 gap-y-6">
        <ControlGroup label="Níveis">
          <LevelPicker value={settings.levels} onChange={(levels) => void saveSettings({ levels })} />
        </ControlGroup>
        <ControlGroup label="Como responder">
          <ToggleGroup
            type="single"
            aria-label="Como responder"
            value={settings.answerMode}
            onValueChange={(value) => value && void saveSettings({ answerMode: value as AnswerMode })}
          >
            <ToggleGroupItem value="escolha">escolher</ToggleGroupItem>
            <ToggleGroupItem value="digitar">digitar</ToggleGroupItem>
          </ToggleGroup>
        </ControlGroup>
      </div>

      <Card interactive={!allSeen} className="border-accent-line md:flex-row md:items-center md:justify-between">
        <CardHeader>
          <CardTitle as="h2" className="text-display-md">
            {allSeen ? (
              title
            ) : (
              <CardAction onClick={(event) => isSecondClick(event) || start("revisao", cardsFor("revisao", desk, nothingDue ? extra : newLeft))}>
                {title}
              </CardAction>
            )}
          </CardTitle>
          <CardDescription>{hint}</CardDescription>
        </CardHeader>
        {!nothingDue && (
          <div className="flex shrink-0 flex-wrap gap-2">
            <Badge tone={study.due ? "accent" : "neutral"} appearance="outline">
              <Repeat aria-hidden="true" />
              {study.due} {study.due === 1 ? "revisão" : "revisões"}
            </Badge>
            <Badge tone="info" appearance="outline">
              {newLeft} {newLeft === 1 ? "nova" : "novas"}
            </Badge>
          </div>
        )}
      </Card>

      <section className="flex flex-col gap-5">
        <SectionTitle size="sm">Treinos</SectionTitle>
        <div className="grid gap-4 md:grid-cols-3">
          <ModeCard icon={<Languages />} title="Partículas" onStart={() => start("particulas", cardsFor("particulas", desk))}>
            は, を, に, で: escolha a partícula que liga a frase.
          </ModeCard>
          <ModeCard icon={<Wand />} title="Conjugação" onStart={() => start("conjugacao", cardsFor("conjugacao", desk))}>
            Passe o verbo do dicionário para a forma pedida.
          </ModeCard>
          <ModeCard icon={<Timer />} title="Contra o relógio" onStart={() => start("relogio", cardsFor("relogio", desk))}>
            Quantas palavras você reconhece em 60 segundos?
          </ModeCard>
        </div>
      </section>

      <section className="flex flex-col gap-5">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <SectionTitle size="sm">Meus textos</SectionTitle>
          <Button variant="secondary" size="sm" onClick={() => setImporting(true)}>
            Importar texto
          </Button>
        </div>
        {study.texts.length === 0 ? (
          <p className="max-w-measure text-base text-ink-muted">
            Cole uma letra de música, um diálogo ou um artigo e estude as palavras dele.
          </p>
        ) : (
          <ul className="grid gap-4 md:grid-cols-3">
            {study.texts.map((text) => (
              <li key={text.id} className="flex">
                <Card interactive className="flex-1 flex-row items-center gap-4 p-5">
                  <FileText aria-hidden="true" className="size-5 shrink-0 text-accent-text" />
                  <div className="flex min-w-0 flex-1 flex-col">
                    <CardTitle className="truncate text-base">
                      <CardAction className="max-w-full truncate" onClick={(event) => isSecondClick(event) || start({ text }, cardsFor({ text }, desk))}>
                        {text.title}
                      </CardAction>
                    </CardTitle>
                    <p className="text-sm text-ink-muted">
                      {text.sentences.length} {text.sentences.length === 1 ? "frase" : "frases"}
                    </p>
                  </div>
                  <IconButton
                    aria-label={`Apagar ${text.title}`}
                    size="sm"
                    className="relative z-base"
                    onClick={() => {
                      void db.texts.delete(text.id);
                      toast({
                        title: "Texto apagado",
                        action: { label: "Desfazer", altText: `Recuperar ${text.title}`, onClick: () => void db.texts.put(text) },
                      });
                    }}
                  >
                    <Trash2 aria-hidden="true" />
                  </IconButton>
                </Card>
              </li>
            ))}
          </ul>
        )}
      </section>

      <ImportDialog open={importing} onOpenChange={setImporting} dictionary={corpus.dictionary} />
    </div>
  );
}

function ModeCard({ icon, title, onStart, children }: { icon: ReactNode; title: string; onStart: () => void; children: ReactNode }) {
  return (
    <Card interactive className="gap-4">
      <span aria-hidden="true" className="text-accent-text [&_svg]:size-6">
        {icon}
      </span>
      <CardHeader>
        <CardTitle>
          <CardAction onClick={(event) => isSecondClick(event) || onStart()}>{title}</CardAction>
        </CardTitle>
        <CardDescription>{children}</CardDescription>
      </CardHeader>
    </Card>
  );
}

