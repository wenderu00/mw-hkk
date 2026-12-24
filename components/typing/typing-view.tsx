"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { CircleCheck, ListChecks, MessageSquareText, Type, Target } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ControlGroup } from "@/components/app/control-group";
import { LoadError } from "@/components/app/load-error";
import { PageSkeleton } from "@/components/app/page-skeleton";
import { warnUnsaved } from "@/components/app/warn-unsaved";
import { LevelPicker } from "@/components/study/level-picker";
import { ImeTrainer } from "@/components/typing/ime-trainer";
import { RoundSummary, type RoundReport } from "@/components/typing/round-summary";
import { TypingTrainer, type TrainerHandle } from "@/components/typing/typing-trainer";
import { Badge } from "@/components/ui/badge";
import { Card, CardAction, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { PageHeader } from "@/components/ui/page-header";
import { SectionTitle } from "@/components/ui/section-title";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { toast } from "@/components/ui/toast";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { isParticle } from "@/lib/data/words";
import { db, type TypingRound } from "@/lib/db";
import { loadCorpus, readProgress, useCorpus, useRequest, useSettings, type Corpus } from "@/lib/hooks";
import { readSettings, saveSettings, type Settings } from "@/lib/settings";
import { stageOf } from "@/lib/srs";
import { accuracy, kpm, queueWord, recordRound } from "@/lib/stats";
import { keepProgress } from "@/lib/storage";
import { KANA_LESSONS, kanaLessonPrompts, sentencePrompts, weakKana, weakPrompts, wordPrompts, type KanaLesson, type TypingPrompt } from "@/lib/typing/lessons";
import { isRanked, wordsToReview, type Round } from "@/lib/typing/round";
import { cn } from "@/lib/utils";

const SPRINT_SECONDS = 60;
/** Textos de uma rodada comum e de uma contra o relógio, que precisa sobrar. */
const ROUND_SIZE = { words: 12, sentences: 6, sprint: 60 };
/** Precisão que marca uma lição de sílabas como feita. */
const DONE_ACCURACY = 90;

type RoundResult = Pick<Round, "kana" | "ms" | "hits" | "misses" | "tally">;

type Lesson = { kind: "kana"; lesson: KanaLesson } | { kind: "minhas" | "palavras" | "frases" | "fracas" };

type Stage =
  | { name: "inicio" }
  | { name: "preparando" }
  | { name: "rodada"; lesson: Lesson; prompts: TypingPrompt[]; seconds?: number; round: number }
  | { name: "resumo"; lesson: Lesson; report: RoundReport };

const TITLES = { minhas: "Minhas palavras", palavras: "Palavras do nível", frases: "Frases", fracas: "Sílabas difíceis" };

const titleOf = (lesson: Lesson) =>
  lesson.kind === "kana" ? `${lesson.lesson.script === "hiragana" ? "Hiragana" : "Katakana"}: ${lesson.lesson.title}` : TITLES[lesson.kind];
const idOf = (lesson: Lesson) => (lesson.kind === "kana" ? lesson.lesson.id : lesson.kind);

async function readTyping() {
  const [progress, kana, rounds] = await Promise.all([readProgress(), db.kana.toArray(), db.rounds.toArray()]);
  return { progress, kana, rounds };
}

/** Tudo de que uma rodada precisa para ser montada. */
type Desk = { settings: Settings; typing: Awaited<ReturnType<typeof readTyping>>; corpus: Corpus };

async function readDesk(): Promise<Desk> {
  const [settings, typing] = await Promise.all([readSettings(), readTyping()]);
  return { settings, typing, corpus: await loadCorpus(settings.levels) };
}

const studiedIn = ({ typing }: Desk) => typing.progress.filter((item) => item.lastAt > 0);

type Options = { sprint: boolean; ime: boolean };

function promptsFor(lesson: Lesson, desk: Desk, { sprint, ime }: Options): TypingPrompt[] {
  const { settings, typing } = desk;
  const { dictionary, corpora } = desk.corpus;
  const chosen = corpora.filter((item) => settings.levels.includes(item.level));
  const words = sprint ? ROUND_SIZE.sprint : ROUND_SIZE.words;
  // O IME já faz a conversão para kanji, então a etapa extra sai.
  const kanjiFrom = settings.kanjiStep && !ime ? dictionary : undefined;
  const studied = studiedIn(desk);
  const learning = new Set(studied.filter((item) => stageOf(item) === "aprendendo").map((item) => item.id));
  switch (lesson.kind) {
    case "kana":
      return kanaLessonPrompts(lesson.lesson, dictionary);
    case "fracas":
      return weakPrompts(typing.kana, dictionary);
    case "minhas":
      return wordPrompts(studied.flatMap((item) => dictionary.get(item.id) ?? []), words, kanjiFrom);
    case "palavras":
      return wordPrompts(chosen.flatMap((level) => level.items).flatMap((item) => dictionary.get(item.w) ?? []), words, kanjiFrom);
    case "frases":
      return sentencePrompts(chosen, learning, { count: sprint ? ROUND_SIZE.sprint : ROUND_SIZE.sentences, maxLength: 24 });
  }
}

type Best = { speed: number; precision: number };

function bestOf(rounds: readonly TypingRound[]) {
  const best = new Map<string, Best>();
  for (const round of rounds.filter(isRanked)) {
    const current = best.get(round.lesson);
    const speed = kpm(round.kana, round.ms);
    const precision = accuracy(round.hits, round.misses);
    best.set(round.lesson, { speed: Math.max(speed, current?.speed ?? 0), precision: Math.max(precision, current?.precision ?? 0) });
  }
  return best;
}

export function TypingView() {
  const settings = useSettings();
  const typing = useLiveQuery(readTyping);
  const { corpus, loading, error, retry } = useCorpus(settings?.levels);
  const failure = error && <LoadError message={error} onRetry={retry} />;
  if (!settings || !typing || !corpus) return failure || <PageSkeleton />;
  return <TypingDesk desk={{ settings, typing, corpus }} loading={loading} notice={failure} />;
}

function TypingDesk({ desk, loading, notice }: { desk: Desk; loading: boolean; notice?: ReactNode }) {
  const { settings, typing, corpus } = desk;
  const [sprint, setSprint] = useState(false);
  const [ime, setIme] = useState(false);
  const [stage, setStage] = useState<Stage>({ name: "inicio" });
  const trainer = useRef<TrainerHandle>(null);
  const best = bestOf(typing.rounds);
  const studied = studiedIn(desk);

  function start(lesson: Lesson, from = desk) {
    const prompts = promptsFor(lesson, from, { sprint, ime });
    if (!prompts.length) {
      const missing = from.settings.levels.some((level) => !from.corpus.corpora.some((item) => item.level === level));
      const waiting = loading ? "Os textos do nível ainda estão carregando" : "Os textos do nível não carregaram";
      toast({ title: missing ? waiting : "Ainda não há textos para este treino" });
      setStage({ name: "inicio" });
      return;
    }
    const seconds = sprint && lesson.kind !== "kana" ? SPRINT_SECONDS : undefined;
    setStage((current) => ({ name: "rodada", lesson, prompts, seconds, round: current.name === "rodada" ? current.round + 1 : 0 }));
  }

  useRequest("treino", async (value) => {
    if (value !== "fracas" && value !== "frases" && value !== "minhas") return;
    // O treino novo toma o lugar de uma rodada aberta, e o que foi digitado nela fica guardado.
    trainer.current?.leave();
    setStage({ name: "preparando" });
    try {
      start({ kind: value }, await readDesk());
    } catch (error) {
      // A tela inicial já mostra o aviso com "Tentar de novo".
      console.error(error);
      setStage({ name: "inicio" });
    }
  });

  const leave = () => setStage({ name: "inicio" });

  // Como em Estudar: quem sai pelo menu e volta quer começar de novo, não reler o resumo.
  useEffect(() => () => setStage((current) => (current.name === "resumo" ? { name: "inicio" } : current)), []);

  /** Fecha a rodada, no fim ou no X, e guarda o que foi digitado. */
  async function close(lesson: Lesson, result: RoundResult, slipped: number[], partial?: true) {
    const { kana, ms, hits, misses, tally } = result;
    if (!kana) {
      if (!partial) toast({ title: "O tempo acabou sem nenhum texto completo" });
      return leave();
    }
    const scheduled = new Set(typing.progress.map((item) => item.id));
    // Nas frases, partículas e palavras fora do JLPT só voltam para quem já as estuda.
    const queued = slipped.flatMap((id) => corpus.dictionary.get(id) ?? []).filter((word) => scheduled.has(word.i) || (word.l > 0 && !isParticle(word)));
    const id = idOf(lesson);
    const title = titleOf(lesson);
    setStage(partial ? { name: "inicio" } : { name: "resumo", lesson, report: { title, kana, ms, hits, misses, tally, queued, best: best.get(id)?.speed } });
    try {
      await recordRound({ lesson: id, title, kana, ms: Math.round(ms), hits, misses, partial }, tally);
      for (const word of queued) await queueWord(word, "digitacao");
    } catch (error) {
      warnUnsaved(error);
      return;
    }
    if (!partial) return void keepProgress();
    const words = queued.length ? ` ${queued.length} ${queued.length === 1 ? "palavra foi" : "palavras foram"} para a revisão de hoje.` : "";
    toast({ title: "Rodada salva", description: `${kana} ${kana === 1 ? "sílaba digitada" : "sílabas digitadas"}.${words}` });
  }

  if (stage.name === "preparando") return <PageSkeleton />;

  if (stage.name === "rodada") {
    const { lesson } = stage;
    const usesIme = ime && !["kana", "fracas"].includes(lesson.kind);
    return usesIme ? (
      <ImeTrainer
        ref={trainer}
        key={stage.round}
        prompts={stage.prompts}
        settings={settings}
        seconds={stage.seconds}
        onFinish={(result) => void close(lesson, { ...result, tally: new Map() }, [])}
        onLeave={(result) => void close(lesson, { ...result, tally: new Map() }, [], true)}
      />
    ) : (
      <TypingTrainer
        ref={trainer}
        key={stage.round}
        prompts={stage.prompts}
        settings={settings}
        seconds={stage.seconds}
        onFinish={(round) => void close(lesson, round, wordsToReview(round))}
        onLeave={(round) => void close(lesson, round, wordsToReview(round), true)}
      />
    );
  }
  if (stage.name === "resumo") {
    const { lesson: done } = stage;
    const following = done.kind === "kana" ? KANA_LESSONS[KANA_LESSONS.indexOf(done.lesson) + 1] : undefined;
    return (
      <RoundSummary
        report={stage.report}
        corpus={corpus}
        onAgain={() => start(done)}
        onNext={following && (() => start({ kind: "kana", lesson: following }))}
        onLeave={leave}
      />
    );
  }

  const hasWeak = weakKana(typing.kana, 1).length > 0;
  return (
    <div className="flex flex-col gap-10">
      <PageHeader title="Digitar" description="Do hiragana às frases inteiras, com as palavras que você está aprendendo." />
      {notice}

      <div className="flex flex-wrap gap-x-10 gap-y-6">
        <ControlGroup label="Níveis">
          <LevelPicker value={settings.levels} onChange={(levels) => void saveSettings({ levels })} />
        </ControlGroup>
        <ControlGroup label="Duração">
          <ToggleGroup type="single" aria-label="Duração" value={sprint ? "tempo" : "rodada"} onValueChange={(value) => value && setSprint(value === "tempo")}>
            <ToggleGroupItem value="rodada">rodada</ToggleGroupItem>
            <ToggleGroupItem value="tempo">{SPRINT_SECONDS} segundos</ToggleGroupItem>
          </ToggleGroup>
        </ControlGroup>
        <ControlGroup label="Leitura na tela">
          <ToggleGroup
            type="single"
            aria-label="Leitura na tela"
            value={settings.guide}
            onValueChange={(value) => value && void saveSettings({ guide: value as Settings["guide"] })}
          >
            <ToggleGroupItem value="romaji">romaji</ToggleGroupItem>
            <ToggleGroupItem value="kana">só kana</ToggleGroupItem>
            <ToggleGroupItem value="nenhuma">nenhuma</ToggleGroupItem>
          </ToggleGroup>
        </ControlGroup>
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 text-sm leading-none font-medium text-ink">Opções</legend>
          <div className="flex min-h-control flex-wrap items-center gap-x-6 gap-y-3">
            <Option label="Teclado na tela" className="hidden md:inline-flex" checked={settings.keyboard} onChange={(keyboard) => void saveSettings({ keyboard })} />
            <Option label="Escolher o kanji" checked={settings.kanjiStep} disabled={ime} onChange={(kanjiStep) => void saveSettings({ kanjiStep })} />
            <Option label="IME do sistema" checked={ime} onChange={setIme} />
          </div>
        </fieldset>
      </div>

      <section className="flex flex-col gap-5">
        <SectionTitle size="sm">Palavras e frases</SectionTitle>
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {studied.length >= 3 && (
            <LessonCard icon={<ListChecks />} title={TITLES.minhas} best={best.get("minhas")} onStart={() => start({ kind: "minhas" })}>
              As {studied.length} palavras que você já estudou nas frases.
            </LessonCard>
          )}
          <LessonCard icon={<Type />} title={TITLES.palavras} best={best.get("palavras")} onStart={() => start({ kind: "palavras" })}>
            Digite a leitura e escolha a escrita em kanji.
          </LessonCard>
          <LessonCard icon={<MessageSquareText />} title={TITLES.frases} best={best.get("frases")} onStart={() => start({ kind: "frases" })}>
            Frases inteiras, com preferência pelas palavras em estudo.
          </LessonCard>
          {hasWeak && (
            <LessonCard icon={<Target />} title={TITLES.fracas} best={best.get("fracas")} onStart={() => start({ kind: "fracas" })}>
              As sílabas que você mais erra e palavras com elas.
            </LessonCard>
          )}
        </div>
      </section>

      <section className="flex flex-col gap-5">
        <SectionTitle size="sm">Sílabas</SectionTitle>
        <Tabs defaultValue="hiragana">
          <TabsList>
            <TabsTrigger value="hiragana">Hiragana</TabsTrigger>
            <TabsTrigger value="katakana">Katakana</TabsTrigger>
          </TabsList>
          {(["hiragana", "katakana"] as const).map((script) => (
            <TabsContent key={script} value={script}>
              <ol className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {KANA_LESSONS.filter((item) => item.script === script).map((item) => (
                  <li key={item.id} className="flex">
                    <KanaLessonCard lesson={item} best={best.get(item.id)} onStart={() => start({ kind: "kana", lesson: item })} />
                  </li>
                ))}
              </ol>
            </TabsContent>
          ))}
        </Tabs>
      </section>
    </div>
  );
}

type OptionProps = { label: string; checked: boolean; onChange: (checked: boolean) => void; disabled?: boolean; className?: string };

function Option({ label, checked, onChange, disabled, className }: OptionProps) {
  return (
    <Label className={cn("gap-2 font-normal", className)}>
      <Switch checked={checked} disabled={disabled} onCheckedChange={onChange} />
      {label}
    </Label>
  );
}

function LessonCard({ icon, title, best, onStart, children }: { icon: ReactNode; title: string; best?: Best; onStart: () => void; children: ReactNode }) {
  return (
    <Card interactive className="gap-4">
      <div className="flex items-start justify-between gap-3">
        <span aria-hidden="true" className="text-accent-text [&_svg]:size-6">
          {icon}
        </span>
        {best && <Badge className="bg-band">{best.speed} kana/min</Badge>}
      </div>
      <CardHeader>
        <CardTitle>
          <CardAction onClick={onStart}>{title}</CardAction>
        </CardTitle>
        <CardDescription>{children}</CardDescription>
      </CardHeader>
    </Card>
  );
}

function KanaLessonCard({ lesson, best, onStart }: { lesson: KanaLesson; best?: Best; onStart: () => void }) {
  const done = best !== undefined && best.precision >= DONE_ACCURACY;
  return (
    <Card interactive className="flex-1 gap-3 p-5">
      <div className="flex items-center justify-between gap-3">
        <CardTitle className="text-base">
          <CardAction onClick={onStart}>{lesson.title}</CardAction>
        </CardTitle>
        {done && (
          <span className="flex items-center gap-1.5 text-sm text-success-text">
            <CircleCheck aria-hidden="true" className="size-4" />
            feita
          </span>
        )}
      </div>
      <p lang="ja" className="line-clamp-2 text-lead text-ink-soft">
        {lesson.kana.map((kana) => (
          <span key={kana} className="mr-2 inline-block">
            {kana}
          </span>
        ))}
      </p>
      <p className="mt-auto font-mono text-mono-xs text-ink-muted">{best ? `${best.speed} kana/min, ${best.precision}%` : "ainda não feita"}</p>
    </Card>
  );
}
