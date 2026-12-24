#!/usr/bin/env bash
# Baixa as fontes brutas do corpus para data/raw/ (fora do git).
# Fontes: Tatoeba (CC-BY 2.0 FR), JMdict via jmdict-simplified (CC-BY-SA 4.0, EDRDG)
# e listas JLPT de Jonathan Waller com IDs do JMdict (yomitan-jlpt-vocab, CC-BY-SA 4.0).
set -euo pipefail

RAW="$(cd "$(dirname "$0")/.." && pwd)/data/raw"
mkdir -p "$RAW"
cd "$RAW"

TATOEBA="https://downloads.tatoeba.org/exports"
JMDICT_TAG="${JMDICT_TAG:-3.6.2+20261221203755}"
JMDICT_TAG_URL="${JMDICT_TAG//+/%2B}"
JLPT="https://raw.githubusercontent.com/stephenmk/yomitan-jlpt-vocab/main/original_data"

fetch() {
  local url="$1" out="$2"
  if [[ -s "$out" ]]; then echo "já existe: $out"; return; fi
  echo "baixando: $url"
  curl -fsSL --retry 3 -o "$out.part" "$url"
  mv "$out.part" "$out"
}

fetch "$TATOEBA/per_language/jpn/jpn_sentences.tsv.bz2" jpn_sentences.tsv.bz2
fetch "$TATOEBA/per_language/por/por_sentences.tsv.bz2" por_sentences.tsv.bz2
fetch "$TATOEBA/per_language/jpn/jpn-eng_links.tsv.bz2" jpn-eng_links.tsv.bz2
fetch "$TATOEBA/per_language/jpn/jpn-por_links.tsv.bz2" jpn-por_links.tsv.bz2
fetch "$TATOEBA/per_language/eng/eng-por_links.tsv.bz2" eng-por_links.tsv.bz2
fetch "$TATOEBA/per_language/jpn/jpn_transcriptions.tsv.bz2" jpn_transcriptions.tsv.bz2
fetch "$TATOEBA/jpn_indices.tar.bz2" jpn_indices.tar.bz2
fetch "https://github.com/scriptin/jmdict-simplified/releases/download/$JMDICT_TAG_URL/jmdict-eng-$JMDICT_TAG_URL.json.zip" jmdict-eng.json.zip
for level in n5 n4 n3 n2 n1; do fetch "$JLPT/$level.csv" "jlpt-$level.csv"; done

for f in jpn_sentences por_sentences jpn-eng_links jpn-por_links eng-por_links jpn_transcriptions; do
  [[ -s "$f.tsv" ]] || bzip2 -dkc "$f.tsv.bz2" > "$f.tsv"
done
[[ -s jpn_indices.csv ]] || tar -xjf jpn_indices.tar.bz2
[[ -s jmdict-eng.json ]] || { unzip -o -q jmdict-eng.json.zip && mv jmdict-eng-*.json jmdict-eng.json; }

echo "pronto:"; ls -la "$RAW"
