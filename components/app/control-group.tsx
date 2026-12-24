import type { ReactNode } from "react";

/** Rótulo visível para um grupo de opções, que já traz o próprio aria-label. */
export function ControlGroup({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm leading-none font-medium text-ink">{label}</p>
      {children}
    </div>
  );
}
