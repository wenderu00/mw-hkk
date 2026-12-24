"use client";

import { Download, Upload } from "lucide-react";
import { useRef, useState, type ReactNode } from "react";
import { PageSkeleton } from "@/components/app/page-skeleton";
import { useReturnFocus } from "@/components/app/use-return-focus";
import { warnUnsaved } from "@/components/app/warn-unsaved";
import { LevelPicker } from "@/components/study/level-picker";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { PageHeader } from "@/components/ui/page-header";
import { SectionTitle } from "@/components/ui/section-title";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import { toast } from "@/components/ui/toast";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { exportBackup, readBackup, resetProgress, restoreBackup, type Backup } from "@/lib/backup";
import { dayKey } from "@/lib/dates";
import { useSettings } from "@/lib/hooks";
import { saveSettings, type Settings } from "@/lib/settings";

const save = (change: Partial<Settings>) => void saveSettings(change).catch(warnUnsaved);

export function SettingsView() {
  const settings = useSettings();
  if (!settings) return <PageSkeleton />;
  return (
    <div className="flex flex-col gap-12">
      <PageHeader title="Ajustes" />
      <StudySettings settings={settings} />
      <ReadingSettings settings={settings} />
      <Section title="Aparência">
        <Row label="Tema">
          <ThemeToggle />
        </Row>
      </Section>
      <DataSettings />
    </div>
  );
}

function StudySettings({ settings }: { settings: Settings }) {
  return (
    <Section title="Estudo">
      <Row label="Níveis" hint="De onde saem as palavras novas. Começa pelo mais fácil.">
        <LevelPicker value={settings.levels} onChange={(levels) => save({ levels })} />
      </Row>
      <Amount label="Meta diária" unit="frases" value={settings.dailyGoal} options={[10, 20, 30, 50, 100]} onChange={(dailyGoal) => save({ dailyGoal })} />
      <Amount
        label="Palavras novas por dia"
        hint="Cada palavra nova vira várias revisões nos dias seguintes."
        unit="palavras"
        value={settings.newPerDay}
        options={[0, 5, 10, 15, 20, 30]}
        onChange={(newPerDay) => save({ newPerDay })}
      />
      <Amount label="Tamanho da sessão" unit="frases" value={settings.sessionSize} options={[10, 20, 30, 50]} onChange={(sessionSize) => save({ sessionSize })} />
    </Section>
  );
}

function ReadingSettings({ settings }: { settings: Settings }) {
  return (
    <Section title="Leitura">
      <Row label="Furigana" hint="A leitura em kana sobre os kanji das frases.">
        <Choice
          label="Furigana"
          value={settings.furigana}
          options={{ sempre: "sempre", depois: "depois de responder", nunca: "nunca" }}
          onChange={(furigana) => save({ furigana })}
        />
      </Row>
    </Section>
  );
}

/** "O backup de 12/12/2026 tem 340 palavras." */
function describeBackup({ exportedAt, words }: Backup) {
  const date = new Date(exportedAt);
  const when = Number.isNaN(date.getTime()) ? "" : ` de ${date.toLocaleDateString("pt-BR")}`;
  return `O backup${when} tem ${words} ${words === 1 ? "palavra" : "palavras"}.`;
}

function DataSettings() {
  const file = useRef<HTMLInputElement>(null);
  const [backup, setBackup] = useState<Backup>();
  const focus = useReturnFocus();

  async function download() {
    const url = URL.createObjectURL(new Blob([await exportBackup()], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `mw-hkk-${dayKey()}.json`;
    link.click();
    URL.revokeObjectURL(url);
  }

  async function open(selected: File) {
    try {
      setBackup(readBackup(await selected.text()));
    } catch (error) {
      toast({ title: "O backup não foi restaurado", description: error instanceof Error ? error.message : undefined, tone: "danger" });
    }
  }

  async function restore(chosen: Backup) {
    try {
      await restoreBackup(chosen);
      toast({ title: "Backup restaurado", tone: "success" });
    } catch (error) {
      warnUnsaved(error);
    }
  }

  return (
    <Section title="Dados">
      <p className="max-w-measure text-base text-ink-soft">
        O progresso fica só neste navegador. Baixe um backup para não perder nada ou para levar a outro aparelho. O Safari apaga
        os dados de um site depois de 7 dias sem uso.
      </p>
      <div className="flex flex-wrap gap-3">
        <Button variant="secondary" onClick={() => void download()}>
          <Download aria-hidden="true" />
          Baixar backup
        </Button>
        <Button variant="secondary" onClick={() => file.current?.click()}>
          <Upload aria-hidden="true" />
          Restaurar backup
        </Button>
        <input
          ref={file}
          type="file"
          accept="application/json,.json"
          className="sr-only"
          tabIndex={-1}
          aria-label="Arquivo de backup"
          onChange={(event) => {
            const selected = event.target.files?.[0];
            event.target.value = "";
            if (selected) void open(selected);
          }}
        />
        <AlertDialog open={backup !== undefined} onOpenChange={(isOpen) => !isOpen && setBackup(undefined)}>
          {backup && (
            <AlertDialogContent {...focus}>
              <AlertDialogHeader>
                <AlertDialogTitle>Trocar os dados deste navegador?</AlertDialogTitle>
                <AlertDialogDescription>
                  {describeBackup(backup)} Ele entra no lugar do progresso, dos textos e dos ajustes que estão aqui. Não dá para desfazer.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancelar</AlertDialogCancel>
                <AlertDialogAction onClick={() => void restore(backup)}>Restaurar backup</AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          )}
        </AlertDialog>
        <AlertDialog>
          <AlertDialogTrigger asChild>
            <Button variant="ghost" className="text-danger-text">
              Apagar progresso
            </Button>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Apagar todo o progresso?</AlertDialogTitle>
              <AlertDialogDescription>
                Somem as revisões, os pontos, a sequência e as estatísticas de digitação. Os ajustes e os textos importados ficam. Não dá para desfazer.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancelar</AlertDialogCancel>
              <AlertDialogAction
                onClick={async () => {
                  try {
                    await resetProgress();
                    toast({ title: "Progresso apagado" });
                  } catch (error) {
                    warnUnsaved(error);
                  }
                }}
              >
                Apagar progresso
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    </Section>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="grid gap-6 lg:grid-cols-[14rem_minmax(0,1fr)]">
      <SectionTitle size="sm">{title}</SectionTitle>
      <div className="flex flex-col gap-6">{children}</div>
    </section>
  );
}

function Row({ label, hint, control, children }: { label: string; hint?: string; control?: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-8 gap-y-3">
      <div className="flex max-w-md flex-col gap-1.5">
        {control ? <Label htmlFor={control}>{label}</Label> : <p className="text-sm leading-none font-medium text-ink">{label}</p>}
        {hint && <p className="text-sm text-ink-muted">{hint}</p>}
      </div>
      {children}
    </div>
  );
}

function Amount({ label, hint, unit, value, options, onChange }: { label: string; hint?: string; unit: string; value: number; options: number[]; onChange: (value: number) => void }) {
  return (
    <Row label={label} hint={hint}>
      <Select value={String(value)} onValueChange={(next) => onChange(Number(next))}>
        <SelectTrigger aria-label={label} className="w-44">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {options.map((option) => (
            <SelectItem key={option} value={String(option)}>
              {option} {unit}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </Row>
  );
}

function Choice<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: Record<T, string>; onChange: (value: T) => void }) {
  return (
    <ToggleGroup type="single" aria-label={label} value={value} onValueChange={(next) => next && onChange(next as T)}>
      {(Object.entries(options) as [T, string][]).map(([key, text]) => (
        <ToggleGroupItem key={key} value={key}>
          {text}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}
