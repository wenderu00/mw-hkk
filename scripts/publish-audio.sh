#!/usr/bin/env bash
# Prepara a narração (MP3 de 64 kbps), atualiza public/data/audio.json e envia os arquivos para a VPS.
# Sem AUDIO_DESTINO (ex.: usuario@servidor:vps/audio/hkk/), só prepara. Precisa de ffmpeg e rsync.
set -euo pipefail

ORIGEM="${AUDIO_DIR:-$HOME/audios-hkk}"
RAIZ="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ORIGEM"
mkdir -p leves/frases leves/palavras

# Só o que é novo ou foi refeito.
converte() {
  [[ "leves/$1" -nt "$1" ]] && return
  ffmpeg -nostdin -v error -y -i "$1" -ac 1 -b:a 64k -map_metadata -1 -f mp3 "leves/$1.part"
  mv "leves/$1.part" "leves/$1"
}
export -f converte
find frases palavras -name '*.mp3' -print0 | xargs -0 -P 4 -I{} bash -c 'set -e; converte "$1"' _ {}

node - "$ORIGEM" "$RAIZ/public/data/audio.json" <<'JS'
const { readdirSync, readFileSync, writeFileSync } = require("node:fs");
const [, , from, to] = process.argv;
const ids = (kind) => readdirSync(`${from}/leves/${kind}`).filter((name) => name.endsWith(".mp3")).map((name) => parseInt(name, 10)).sort((a, b) => a - b);
// Cada áudio refeito aparece de novo no registro: a versão sobe e o navegador larga o antigo.
const made = readFileSync(`${from}/registro.jsonl`, "utf8").trim().split("\n").map((line) => JSON.parse(line).file);
const index = { v: 1 + made.length - new Set(made).size, frases: ids("frases"), palavras: ids("palavras") };
writeFileSync(to, JSON.stringify(index));
console.log(`versão ${index.v}: ${index.frases.length} frases, ${index.palavras.length} palavras`);
JS
du -sh leves

if [[ -n "${AUDIO_DESTINO:-}" ]]; then
  rsync -rt --chmod=D755,F644 --exclude='*.part' --stats leves/ "$AUDIO_DESTINO" | grep -E 'files transferred|total size'
else
  echo "AUDIO_DESTINO vazio: nada enviado."
fi
