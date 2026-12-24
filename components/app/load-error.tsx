import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";

export function LoadError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <Alert
      role="alert"
      tone="danger"
      title="As frases não carregaram"
      action={
        <Button size="sm" variant="secondary" onClick={onRetry}>
          Tentar de novo
        </Button>
      }
    >
      {message}
    </Alert>
  );
}
