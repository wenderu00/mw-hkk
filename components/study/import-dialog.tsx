"use client";

import { useState } from "react";
import { useReturnFocus } from "@/components/app/use-return-focus";
import { warnUnsaved } from "@/components/app/warn-unsaved";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";
import { buildLexicon, importText } from "@/lib/custom/segment";
import type { Dictionary } from "@/lib/data/corpus";
import { db } from "@/lib/db";

export type ImportDialogProps = { open: boolean; onOpenChange: (open: boolean) => void; dictionary: Dictionary };

export function ImportDialog({ open, onOpenChange, dictionary }: ImportDialogProps) {
  const focus = useReturnFocus();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="lg" {...focus}>
        <ImportForm dictionary={dictionary} onDone={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}

function ImportForm({ dictionary, onDone }: { dictionary: Dictionary; onDone: () => void }) {
  const [title, setTitle] = useState("");
  const [text, setText] = useState("");
  const [failed, setFailed] = useState(false);

  async function save() {
    const { sentences, skipped } = importText(text, buildLexicon(dictionary), dictionary);
    if (!sentences.length) {
      setFailed(true);
      return;
    }
    try {
      await db.texts.add({ title: title.trim() || sentences[0]!.jp.slice(0, 24), createdAt: Date.now(), sentences });
    } catch (error) {
      warnUnsaved(error);
      return;
    }
    toast({
      title: `${sentences.length} ${sentences.length === 1 ? "frase importada" : "frases importadas"}`,
      description: skipped.length
        ? `${skipped.length === 1 ? "1 linha ficou" : `${skipped.length} linhas ficaram`} de fora, sem palavra conhecida.`
        : undefined,
      tone: "success",
    });
    onDone();
  }

  return (
    <form
      className="flex flex-col gap-6"
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <DialogHeader>
        <DialogTitle>Importar texto</DialogTitle>
        <DialogDescription>
          Uma frase por linha. Para guardar a tradução, escreva a frase, uma barra (|) e a tradução.
        </DialogDescription>
      </DialogHeader>
      <FormField label="Título">
        <Input value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Opcional" />
      </FormField>
      <FormField label="Texto em japonês" required>
        <Textarea
          lang="ja"
          rows={8}
          value={text}
          onChange={(event) => {
            setText(event.target.value);
            setFailed(false);
          }}
          placeholder="毎日新聞を読みます。| Leio o jornal todo dia."
        />
      </FormField>
      {failed && (
        <Alert tone="warning" title="Nenhuma palavra reconhecida">
          O texto precisa ter palavras das listas do JLPT. Confira se ele está em japonês.
        </Alert>
      )}
      <DialogFooter>
        <Button type="submit" disabled={!text.trim()}>
          Importar
        </Button>
      </DialogFooter>
    </form>
  );
}
