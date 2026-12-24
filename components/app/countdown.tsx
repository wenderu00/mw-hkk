"use client";

import { Timer } from "lucide-react";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { Progress } from "@/components/ui/progress";

/** Tempo que resta num treino contra o relógio. */
export function Countdown({ seconds, onEnd }: { seconds: number; onEnd: () => void }) {
  const [left, setLeft] = useState(seconds);
  // A hora do fim fica marcada na primeira vez: sair da página e voltar não devolve o tempo.
  const deadline = useRef(0);
  const finish = useEffectEvent(onEnd);

  useEffect(() => {
    deadline.current ||= performance.now() + seconds * 1000;
    const timer = setInterval(() => {
      const rest = Math.max(0, Math.ceil((deadline.current - performance.now()) / 1000));
      setLeft(rest);
      if (rest > 0) return;
      clearInterval(timer);
      finish();
    }, 200);
    return () => clearInterval(timer);
  }, [seconds]);

  return (
    <div role="timer" className="flex flex-1 items-center gap-3">
      <Timer aria-hidden="true" className="size-5 shrink-0 text-ink-muted" />
      <Progress className="flex-1" value={left} max={seconds} size="sm" aria-label="Tempo restante" valueText={`${left} segundos`} />
      <span className="font-mono text-mono-sm tabular-nums">{left}s</span>
    </div>
  );
}
