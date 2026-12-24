"use client";

import { Suspense, use, type ReactNode } from "react";
import { browser } from "react-dom";

function Gate({ children }: { children: ReactNode }) {
  use(browser("O progresso fica no IndexedDB, que só existe no navegador."));
  return children;
}

/** Deixa o conteúdo fora do HTML do servidor: o progresso e a data só existem no navegador. */
export function BrowserOnly({ fallback = null, children }: { fallback?: ReactNode; children: ReactNode }) {
  return (
    <Suspense fallback={fallback}>
      <Gate>{children}</Gate>
    </Suspense>
  );
}
