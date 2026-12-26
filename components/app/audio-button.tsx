"use client";

import { Square, Volume2 } from "lucide-react";
import { useEffect } from "react";
import { IconButton } from "@/components/ui/icon-button";
import { toast } from "@/components/ui/toast";
import { playAudio, stopAudio, useAudio, usePlaying, type AudioKind } from "@/lib/audio";

export type AudioButtonProps = {
  kind: AudioKind;
  id?: number;
  /** Toca sozinho quando o botão aparece. */
  autoPlay?: boolean;
  className?: string;
};

/** Ouvir a frase ou a palavra. Não aparece quando não há narração. */
export function AudioButton({ kind, id, autoPlay, className }: AudioButtonProps) {
  const src = useAudio(kind, id);
  return src && <PlayButton key={src} src={src} label={kind === "frases" ? "Ouvir a frase" : "Ouvir a palavra"} autoPlay={autoPlay} className={className} />;
}

function PlayButton({ src, label, autoPlay = false, className }: { src: string; label: string; autoPlay?: boolean; className?: string }) {
  const playing = usePlaying(src);
  useEffect(() => {
    // O navegador pode bloquear o som ou a rede falhar. Ninguém pediu este áudio, então não há aviso: o botão continua ali.
    if (autoPlay) playAudio(src).catch(() => {});
    // A frase saiu da tela: a voz dela não continua por cima da próxima.
    return () => stopAudio(src);
  }, [src, autoPlay]);
  return (
    <IconButton
      type="button"
      size="sm"
      aria-label={playing ? "Parar o áudio" : label}
      className={className}
      // O foco fica onde estava: no campo de digitação ou no botão de continuar.
      onMouseDown={(event) => event.preventDefault()}
      onClick={() => {
        if (playing) stopAudio(src);
        else playAudio(src).catch(() => toast({ title: "O áudio não tocou", description: "Confira a conexão com a internet e tente de novo.", tone: "danger" }));
      }}
    >
      {playing ? <Square aria-hidden="true" /> : <Volume2 aria-hidden="true" />}
    </IconButton>
  );
}
