import NextLink from "next/link";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";

export default function NotFound() {
  return (
    <>
      <h1 className="sr-only">Erro 404</h1>
      <EmptyState
        title="Página não encontrada"
        description="O endereço não existe neste app."
        actions={
          <Button asChild>
            <NextLink href="/">Ir para o início</NextLink>
          </Button>
        }
      />
    </>
  );
}
