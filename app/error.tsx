"use client";

import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";

export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  return (
    <>
      <h1 className="sr-only">Erro</h1>
      <EmptyState
        title="Esta tela quebrou"
        description="O que você já respondeu está salvo. Tente abrir de novo ou recarregue a página."
        comment={error instanceof Error ? error.message : undefined}
        actions={<Button onClick={retry}>Tentar de novo</Button>}
      />
    </>
  );
}
