"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { AudioButton } from "@/components/app/audio-button";
import { Ruby, SentenceText } from "@/components/app/jp-text";
import { useReturnFocus } from "@/components/app/use-return-focus";
import { warnUnsaved } from "@/components/app/warn-unsaved";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "@/components/ui/toast";
import { placesOf } from "@/lib/cloze/session";
import { displayForm, posNames } from "@/lib/data/words";
import { relativeDay } from "@/lib/dates";
import { db } from "@/lib/db";
import { useDay, type Corpus } from "@/lib/hooks";
import { stageOf } from "@/lib/srs";
import { queueWord } from "@/lib/stats";

const stageTones = { nova: "info", aprendendo: "accent", dominada: "success" } as const;

const untilReview = (due: string, today: string) => (due <= today ? "na fila de hoje" : `revisão ${relativeDay(today, due)}`);

export type WordDialogProps = { wordId: number | null; corpus: Corpus; onClose: () => void };

/** Verbete de uma palavra, com o estado dela nas revisões. */
export function WordDialog({ wordId, corpus, onClose }: WordDialogProps) {
  const word = wordId === null ? undefined : corpus.dictionary.get(wordId);
  const focus = useReturnFocus();
  return (
    <Dialog open={Boolean(word)} onOpenChange={(open) => !open && onClose()}>
      {word && (
        <DialogContent {...focus}>
          <WordEntry key={word.i} wordId={word.i} corpus={corpus} />
        </DialogContent>
      )}
    </Dialog>
  );
}

function WordEntry({ wordId, corpus }: { wordId: number; corpus: Corpus }) {
  const word = corpus.dictionary.get(wordId)!;
  const today = useDay();
  const status = useLiveQuery(async () => ({ progress: await db.words.get(wordId) }), [wordId]);
  const form = displayForm(word);
  const examples = placesOf(wordId, corpus.corpora).slice(0, 2);
  const progress = status?.progress;
  const waiting = progress && progress.due > today;

  async function queue() {
    try {
      const result = await queueWord(word, "manual");
      toast({ title: result === "adicionada" ? "Palavra adicionada às revisões" : "Revisão adiantada para hoje", tone: "success" });
    } catch (error) {
      warnUnsaved(error);
    }
  }

  return (
    <>
      <DialogHeader>
        <div className="flex items-center gap-2">
          <DialogTitle asChild>
            <h2 lang="ja" className="text-display-md">
              <Ruby text={form} reading={word.r} show={form !== word.r} />
            </h2>
          </DialogTitle>
          <AudioButton kind="palavras" id={word.i} />
        </div>
        <DialogDescription>{word.g}</DialogDescription>
      </DialogHeader>
      <div className="flex flex-wrap gap-2">
        {word.l > 0 && (
          <Badge appearance="outline">N{word.l}</Badge>
        )}
        {posNames(word.p).map((name) => (
          <Badge key={name} className="bg-band">
            {name}
          </Badge>
        ))}
        {word.u && word.k && (
          <Badge className="bg-band">
            em kanji: <span lang="ja">{word.k}</span>
          </Badge>
        )}
      </div>
      {examples.length > 0 && (
        <ul className="flex flex-col gap-4 border-t border-line pt-5">
          {examples.map(({ sentence }) => (
            <li key={sentence.id} className="flex items-start justify-between gap-2">
              <div>
                <SentenceText tokens={sentence.t} furigana className="text-lead" />
                <p className="text-sm text-ink-soft">{sentence.pt}</p>
              </div>
              <AudioButton kind="frases" id={sentence.id} />
            </li>
          ))}
        </ul>
      )}
      <DialogFooter className="items-center justify-between">
        <p className="flex flex-wrap items-center gap-2 text-sm text-ink-soft">
          {progress ? (
            <>
              <Badge tone={stageTones[stageOf(progress)]}>{stageOf(progress)}</Badge>
              {untilReview(progress.due, today)}
            </>
          ) : (
            status && "Fora das suas revisões"
          )}
        </p>
        {status && (!progress || waiting) && (
          <Button variant={progress ? "secondary" : "primary"} size="sm" onClick={queue}>
            {progress ? "Revisar hoje" : "Adicionar às revisões"}
          </Button>
        )}
      </DialogFooter>
    </>
  );
}
