// Gera a narração de um nível no ElevenLabs. Os originais ficam fora do git, em AUDIO_DIR (padrão ~/audios-hkk).
// Uso: node --env-file=.env.local scripts/build-audio.mjs <nível> [--limite n] [--teto créditos]
// O que já existe não é gerado de novo: cada pedido é cobrado, até uma repetição.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync, appendFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { parseArgs } from "node:util";

const { values, positionals } = parseArgs({ allowPositionals: true, options: { limite: { type: "string" }, teto: { type: "string", default: "13500" } } });
const level = Number(positionals[0]);
const key = process.env.ELEVENLABS_API_KEY;
if (![1, 2, 3, 4, 5].includes(level)) throw new Error("Diga o nível, de 1 a 5");
if (!key) throw new Error("Falta ELEVENLABS_API_KEY no .env.local");

/** Haruno - Calm & Low. */
const VOICE = "b02kNc4YmZR6NvjjXr2a";
const MODEL = "eleven_v4";
const PARALLEL = 3;
const LIMIT = values.limite ? Number(values.limite) : Infinity;
const CEILING = Number(values.teto);

const out = process.env.AUDIO_DIR ?? join(homedir(), "audios-hkk");
mkdirSync(join(out, "frases"), { recursive: true });
mkdirSync(join(out, "palavras"), { recursive: true });

const read = (name) => JSON.parse(readFileSync(new URL(`../public/data/${name}.json`, import.meta.url), "utf8"));
const { words } = read("words");
const { items, sentences } = read(`n${level}`);
const byId = new Map(words.map((word) => [word.i, word]));

const readings = new Map();
for (const word of words) {
  for (const text of [word.k, ...(word.x ?? [])]) if (text) readings.set(text, (readings.get(text) ?? new Set()).add(word.r));
}

/** O texto que a voz recebe. O kanji ajuda na entonação, mas sozinho pode ter outra leitura: aí vai em kana. */
function spoken(word) {
  const form = word.u || !word.k ? word.r : word.k;
  const unsure = [...form].length === 1 || (form === word.k && readings.get(form).size > 1);
  return `${unsure ? word.r : form}。`;
}

const jobs = [
  ...sentences.map((sentence) => ({ file: `frases/${sentence.id}.mp3`, text: sentence.jp })),
  ...items.flatMap(({ w }) => (byId.has(w) ? [{ file: `palavras/${w}.mp3`, text: spoken(byId.get(w)) }] : [])),
].filter(({ file }) => !existsSync(join(out, file)));
const queue = jobs.slice(0, LIMIT);
console.log(`N${level}: faltam ${jobs.length}, vou gerar ${queue.length}`);

let spent = 0;
let made = 0;
let stop = "";
const failed = [];
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function generate({ file, text }) {
  for (let attempt = 0; attempt < 6; attempt++) {
    let response;
    let audio;
    try {
      response = await fetch("https://api.elevenlabs.io/v1/text-to-dialogue?output_format=mp3_44100_128", {
        method: "POST",
        headers: { "xi-api-key": key, "content-type": "application/json" },
        body: JSON.stringify({ model_id: MODEL, language_code: "ja", inputs: [{ text, voice_id: VOICE }] }),
        signal: AbortSignal.timeout(60_000),
      });
      audio = Buffer.from(await response.arrayBuffer());
    } catch (error) {
      console.log(`rede: ${file}: ${error.message}`);
      await wait(2000 * 2 ** attempt);
      continue;
    }
    if (response.ok && audio.length > 1000) {
      spent += Number(response.headers.get("character-cost") ?? 0);
      // Só vira .mp3 depois de inteiro: uma interrupção não deixa arquivo pela metade.
      writeFileSync(join(out, `${file}.part`), audio);
      renameSync(join(out, `${file}.part`), join(out, file));
      appendFileSync(join(out, "registro.jsonl"), JSON.stringify({ file, text, model: MODEL, voice: VOICE }) + "\n");
      if (++made % 100 === 0) console.log(`${made}/${queue.length}, ${spent} créditos`);
      return;
    }
    const detail = response.ok ? "áudio vazio" : audio.toString().slice(0, 300);
    if (response.status === 429 || response.status >= 500) {
      await wait(2000 * 2 ** attempt);
      continue;
    }
    if ([401, 402, 403].includes(response.status)) stop = `${response.status} ${detail}`;
    failed.push(`${file} ${text} ${response.status} ${detail}`);
    return;
  }
  failed.push(`${file} ${text}: desisti depois de 6 tentativas`);
}

async function worker() {
  while (queue.length > next && !stop) {
    if (spent >= CEILING) stop = `teto de ${CEILING} créditos`;
    else if (failed.length > 20) stop = "falhas demais";
    else await generate(queue[next++]);
  }
}
let next = 0;
await Promise.all(Array.from({ length: PARALLEL }, worker));
console.log(`Feitos ${made}, ${spent} créditos, ${failed.length} falhas${stop ? `. Parei: ${stop}` : ""}`);
for (const line of failed) console.log("FALHA", line);
if (stop || failed.length) process.exitCode = 1;
