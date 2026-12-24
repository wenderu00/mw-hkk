"use client";

import { useRef } from "react";

/** Um diálogo aberto por código, sem DialogTrigger, não sabe a quem devolver o foco quando fecha. */
export function useReturnFocus() {
  const opener = useRef<Element | null>(null);
  return {
    onOpenAutoFocus: () => {
      opener.current = document.activeElement;
    },
    onCloseAutoFocus: (event: Event) => {
      event.preventDefault();
      if (opener.current instanceof HTMLElement) opener.current.focus();
    },
  };
}
