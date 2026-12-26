"use client";

import { useSyncExternalStore } from "react";

/**
 * Narração gerada por scripts/build-audio.mjs. Os MP3 não ficam no repositório nem na imagem: o nginx os serve de uma
 * pasta da VPS, em /audio/. public/data/audio.json diz quais existem.
 */
export type AudioKind = "frases" | "palavras";
export type AudioIndex = { v: number } & Record<AudioKind, number[]>;
type Narrated = Record<AudioKind, ReadonlySet<number>> & { v: number };

export const audioPath = (kind: AudioKind, id: number, version: number) => `/audio/${kind}/${id}.mp3?v=${version}`;

// ---------------------------------------------------------------- lista do que tem áudio

let index: Narrated | undefined;
let request: Promise<void> | undefined;
const indexListeners = new Set<() => void>();

function loadIndex() {
  request ??= fetch("/data/audio.json")
    .then(async (response) => {
      if (!response.ok) throw new Error(String(response.status));
      const { v, frases, palavras } = (await response.json()) as AudioIndex;
      index = { v, frases: new Set(frases), palavras: new Set(palavras) };
      for (const listener of indexListeners) listener();
    })
    .catch(() => {
      // Sem a lista o app funciona igual, só sem os botões. A próxima tela tenta de novo.
      request = undefined;
    });
}

function subscribeIndex(listener: () => void) {
  indexListeners.add(listener);
  loadIndex();
  return () => void indexListeners.delete(listener);
}

/** Endereço da narração, ou undefined quando ela não existe. */
export function useAudio(kind: AudioKind, id: number | undefined) {
  const narrated = useSyncExternalStore(subscribeIndex, () => index, () => undefined);
  return id !== undefined && narrated?.[kind].has(id) ? audioPath(kind, id, narrated.v) : undefined;
}

// ---------------------------------------------------------------- reprodução

let player: HTMLAudioElement | undefined;
let playing: string | undefined;
const playListeners = new Set<() => void>();

function setPlaying(next: string | undefined) {
  if (next === playing) return;
  playing = next;
  for (const listener of playListeners) listener();
}

function subscribePlaying(listener: () => void) {
  playListeners.add(listener);
  return () => void playListeners.delete(listener);
}

export const usePlaying = (src: string) => useSyncExternalStore(subscribePlaying, () => playing === src, () => false);

/** Para a narração. Com `src`, só se for a dela que está tocando. */
export function stopAudio(src?: string) {
  if (src !== undefined && src !== playing) return;
  player?.pause();
  setPlaying(undefined);
}

/** Toca do começo. Um áudio por vez: o novo interrompe o anterior. Rejeita se o arquivo não tocar. */
export async function playAudio(src: string) {
  if (!player) {
    player = new Audio();
    player.addEventListener("ended", () => setPlaying(undefined));
  }
  player.src = src;
  setPlaying(src);
  try {
    await player.play();
  } catch (error) {
    // Outro áudio, ou o botão de parar, interrompeu este antes de começar: não é uma falha.
    if (error instanceof DOMException && error.name === "AbortError") return;
    if (playing === src) setPlaying(undefined);
    throw error;
  }
}
