# HKK

App para aprender japonês completando frases e treinando a digitação das mesmas palavras. O app é só japonês e português, o vocabulário vai do N5 ao N1 e tudo roda no navegador, sem conta nem servidor.

## Rodar

```bash
npm install
npm run dev
```

Abra http://localhost:3000.

## Publicar

Cada push na `main` testa o app e atualiza https://hkk.marciowendell.com.br (`.github/workflows/docker.yml`). O build gera um site estático em `out/`, servido por nginx. O serviço e a rota ficam no repositório `wenderu00/vps`.

## O que tem

- **Frases:** falta uma palavra, e você escolhe ou digita. Cada palavra volta no dia certo para não esquecer (algoritmo FSRS), de preferência em outra frase.
- **Digitação:** lições de hiragana e katakana, palavras com a etapa de escolher o kanji, frases e treino com o IME do sistema. O app mede kana por minuto, acerto e as sílabas em que você mais erra.
- **Ligação entre os dois:** a digitação usa as palavras que você está estudando. Com a leitura escondida, tropeçar duas vezes, pedir uma sílaba ou escolher o kanji errado devolve a palavra para a revisão.
- **Treinos:** partículas, conjugação e contra o relógio.
- **Meus textos:** cole um texto em japonês e estude as palavras dele.
- **Progresso:** calendário de estudo, cobertura de leitura (de cada 100 palavras nas frases de um nível, quantas você deve lembrar hoje), palavras por nível, próximas revisões, velocidade e palavras que mais escapam.

## Onde fica o progresso

Só no navegador em que você estuda (IndexedDB). Limpar os dados do site apaga tudo, e o Safari faz isso sozinho depois de 7 dias sem uso. Em **Ajustes > Dados** dá para baixar um backup e restaurar em outro aparelho.

No fim de um treino, o app pede ao navegador para não descartar os dados quando faltar espaço. O Firefox mostra uma pergunta: pode permitir.

## Comandos

| Comando | O que faz |
| --- | --- |
| `npm run dev` | servidor de desenvolvimento |
| `npm run build` e `npm start` | versão de produção |
| `npm test` | testes (vitest) |
| `npm run typecheck` | checagem de tipos |
| `npm run lint` | ESLint com as regras do MWDS no modo estrito |
| `npm run data` | baixa as fontes e gera as frases de novo |

## Narração

As frases e palavras do N5 são narradas por uma voz do ElevenLabs (Haruno, modelo `eleven_v4`). Os áudios são gerados uma vez e servidos como arquivos comuns: o app não fala com o ElevenLabs. O que não tem áudio fica sem o botão de ouvir.

```bash
node --env-file=.env.local scripts/build-audio.mjs 5     # gera o que falta do nível, com ELEVENLABS_API_KEY
AUDIO_DESTINO=usuario@servidor:vps/audio/hkk/ bash scripts/publish-audio.sh
```

O primeiro comando gasta créditos (o N5 usa uns 12 mil) e não refaz o que já existe. Os originais ficam em `~/audios-hkk`, **fora do git**: guarde um backup. O segundo cria a versão leve, atualiza `public/data/audio.json` e envia tudo para a pasta da VPS. Depois, faça o commit do `audio.json`.

Para refazer um áudio com a leitura errada, apague o original e rode os dois de novo. No servidor de desenvolvimento, copie `~/audios-hkk/leves` para `public/audio` (fora do git) para ouvir.

## Dados

`npm run data` baixa as fontes para `data/raw/` (uns 240 MB, fora do git) e gera `public/data/` (uns 8 MB, que o app carrega por nível). O dicionário fica fixo na versão de `JMDICT_TAG`, em `scripts/fetch-data.sh`. O que já foi baixado não é baixado de novo: para pegar as frases mais novas do Tatoeba, apague `data/raw/` antes.

`scripts/build-data.mjs` escolhe até quatro frases por palavra e cuida de quatro coisas:

- **Leitura:** vale a que uma pessoa revisou no Tatoeba. Sem revisão, vale a do dicionário. Frase com leitura duvidosa só entra se faltar outra, e nunca no treino de digitação.
- **Grafia:** as listas do JLPT trazem formas antigas, como 曲る. O script troca pela forma comum, 曲がる.
- **Significado:** vem de `data/pt/palavras.tsv`. Palavra sem significado lá fica fora do app, e o script avisa quais são.
- **Tradução:** vale a de `data/pt/frases.tsv`. Sem uma lá, vale a do Tatoeba. Frase sem português fica fora do app.

O português que falta nas fontes fica em `data/pt/`, no git, uma linha por item: ID, japonês e tradução, separados por tab.

- `palavras.tsv` tem os 12.710 significados. O JMdict não tem português.
- `frases.tsv` tem 10.751 traduções: as que o Tatoeba não tem e as que ele traduz errado. Lá, quase todas as portuguesas foram feitas a partir do inglês, e o sentido às vezes se perdeu no caminho: 手術がこわい era "tem medo de faca", e não de cirurgia.

As traduções do Tatoeba que ficaram no app foram conferidas com o japonês. As que entrarem numa atualização das fontes, não: compare a lista de frases antes e depois, e leia as novas.

Para corrigir, mude a linha em `data/pt/` ou acrescente o ID em `scripts/revisao.mjs`, e rode `node scripts/build-data.mjs`. Em `revisao.mjs` dá para:

- **Frase:** tirar do app, desligar a lacuna da palavra errada ou deixar para o fim da fila.
- **Palavra:** acrescentar a que falta nas listas do JLPT, trocar o verbete quando elas apontam para o errado, ou a leitura.

### Limites

- Os textos de `data/pt/` foram escritos por IA (Claude) a partir do japonês, com o inglês do JMdict e do Tatoeba como apoio. Nenhuma pessoa revisou tudo: pode haver erro.
- A mesma IA leu todas as frases do app ao lado do japonês e trocou as traduções do Tatoeba que diziam outra coisa. As que entrarem depois, com dados mais novos, não passam por essa leitura.
- O JLPT não publica listas oficiais, então os níveis são uma estimativa. As listas usadas também esquecem palavras básicas, como 父 e 母: 177 das mais frequentes entraram à mão, com o nível estimado na revisão.

### Fontes

| Fonte | Uso | Licença |
| --- | --- | --- |
| [Tatoeba](https://tatoeba.org) | frases, traduções e leituras | CC-BY 2.0 FR |
| [JMdict, do EDRDG](https://www.edrdg.org/jmdict/j_jmdict.html), via [jmdict-simplified](https://github.com/scriptin/jmdict-simplified) | dicionário | CC-BY-SA 4.0 |
| `data/pt/` | significados e traduções em português | CC-BY-SA 4.0 |
| [Listas de Jonathan Waller](http://www.tanos.co.uk/jlpt/), via [yomitan-jlpt-vocab](https://github.com/stephenmk/yomitan-jlpt-vocab) | níveis do JLPT | CC-BY e CC-BY-SA 4.0 |

Os arquivos de `public/data/` são obra derivada e seguem a CC-BY-SA 4.0. Se publicar o app, mantenha os créditos que aparecem em Ajustes.

## Código

- `app/` e `components/`: telas. `components/ui/` vem do MWDS (`npx shadcn add @marcio/<nome>`), e os ajustes de tema ficam em `app/tema.css`.
- `lib/cloze/`: sessões de frases e correção das respostas.
- `lib/typing/`: conversão de romaji em kana, lições e rodadas.
- `lib/srs.ts`: agenda das revisões.
- `lib/db.ts`: o que é guardado no navegador.
