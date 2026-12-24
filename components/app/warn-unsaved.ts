import { dismissToast, toast } from "@/components/ui/toast";

let last: number | undefined;

/** Avisa que o navegador recusou a gravação. Um aviso por vez: com o disco cheio, toda resposta falharia. */
export function warnUnsaved(error: unknown) {
  console.error(error);
  if (last !== undefined) dismissToast(last);
  last = toast({
    title: "Não foi possível salvar",
    description: "O navegador recusou a gravação. Confira o espaço livre no disco e recarregue a página.",
    tone: "danger",
    duration: 10_000,
  });
}
