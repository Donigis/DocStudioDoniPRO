# DocStudio PRO — Estado do projeto (atualizado em 12/12/2026)

Este arquivo é o resumo completo para continuar o trabalho sem depender da conversa. Quem for mexer no código lê,
nesta ordem: **este arquivo → `ARQUITETURA.md` (árvore, banco, regras de cada fase) → o arquivo que vai mudar.**

## 1. O que é

Leitor e editor de documentos para Android, 100% offline. Vite 8 + Tailwind 3.4 + Capacitor 8, banco Dexie
(IndexedDB). O APK é compilado pelo GitHub Actions (`.github/workflows/build-apk.yml`); o dono não tem git e sobe os
arquivos pelo site do GitHub (passo a passo no `README.md`).

Pasta: `C:\Users\doniz\Desktop\DocStudioPRO`. Projeto **separado** do PDV (`PDVFINAL1711`): as regras do CLAUDE.md do
PDV (fatias, formato De/Até, âncoras) **não** valem aqui. Aqui o código é entregue em arquivos inteiros.

Não é uma refatoração do HTML original: é um app novo, escrito do zero em 6 fases a partir do pedido do dono.

## 2. Fases

| Fase | Conteúdo | Código | Testado no navegador | Testado no celular |
|---|---|---|---|---|
| 1 | Configs, CI, ícone, "Abrir com..." no manifesto | ✓ | — | ✗ |
| 2 | Núcleo, banco, biblioteca (recentes, favoritos, pastas, busca), importar | ✓ | ✓ | ✗ |
| 3 | Leitores (texto, MD, HTML, RTF, código, DOCX, ODT, PPTX, planilha, PDF, EPUB, imagem), painel Aa, paginação, sumário, busca, progresso, leitura automática | ✓ | ✓ | ✗ |
| 4 | Seleção com 4 cores, notas, marcadores, gaveta com abas, exportar notas, voz (TTS) com parágrafo destacado | ✓ | ✓ | ✗ |
| 5 | Editor de texto (TipTap), planilha com fórmulas em português, exportar PDF/DOCX/HTML/MD/TXT/XLSX/CSV, salvar ou compartilhar | ✓ | ✓ | ✗ |
| 6 | Estúdio de impressão (papel, margens, escala, impressora do Android) | ✗ | — | — |

**Nenhuma fase foi testada no celular ainda.** O APK nunca foi compilado no GitHub. Antes da fase 6, o certo é
compilar e testar o que existe (lista na seção 8).

## 3. Mapa do código (`src/`, ~11.700 linhas)

**Entrada:** `main.js` liga tema, plataforma, banco, biblioteca, Voltar e "Abrir com...".

**core/**
- `estado.js` — `estado` (tela: home | workspace | editor; docAbertoId) e eventos `ouvir`/`emitir`
  (`biblioteca:mudou`, `navegar:home`, `autosave:status`, `documento:aberto`, `documento:fechado`).
- `plataforma.js` — `ehNativo`, `empilharVoltar(fn)` (pilha do botão Voltar; devolve a função que tira da pilha),
  tela cheia, barra de status, splash.
- `arquivos-nativos.js` — `escolherArquivos`, `iniciarAbrirCom`/`lerUrlRecebida` (content://), `salvarArquivo`
  (pasta Documentos), `compartilharArquivo`.
- `detectar-formato.js` — extensão/MIME/assinatura → tipo e leitor (`identificarArquivo`).
- `util.js` — escapeHtml, gerarId, extensaoDe, nomeSemExtensao, formatarTamanho/Data, debounce (com `.cancelar`),
  normalizarBusca, base64, nomeDeArquivoSeguro.
- `tema.js` (5 temas, brilho, luz quente), `config-leitura.js` (fonte, tamanho, linha, margem, modo),
  `icones.js` (só os ícones lucide registrados aparecem: **ícone novo tem de ser importado e registrado lá**).

**storage/**
- `banco.js` — Dexie `docstudio_pro` v1: documentos, conteudos, posicoes, marcadores, anotacoes, pastas, config
  (esquema na ARQUITETURA). Funções: adicionarArquivo, criarDocumentoNovo, obterDocumento/Conteudo,
  salvarConteudoEditado, renomear, favoritar, mover, excluir (apaga junto posição, marcadores e notas), listar...
- `autosave.js` — `criarAutoSave(salvar, {atraso, nome})` → agendar, salvarAgora, encerrar, pendente. Grava tudo
  ao esconder a página e no `pause` do Android.

**ui/**
- `home.js` (biblioteca), `importar.js` (seletor, arrastar, URL), `modais.js` (`abrirFolha`, `confirmar`,
  `pedirTexto`, `menuAcoes`: a ação roda 210 ms depois da folha fechar), `toast.js`, `carregando.js`
  (`comCarregando(titulo, sub, tarefa)`).
- `workspace.js` — documento aberto no leitor: barras, progresso, menu ⋮ (Editar, Exportar, modo, foco, voz, notas),
  gaveta, busca, seleção, voz. `abrirDocumento(id)` / `fecharDocumento`.
- `painel-leitura.js`, `sumario.js` (gaveta Sumário/Notas/Marcadores), `busca.js`, `auto-rolagem.js`,
  `selecao.js` (menu flutuante; `limiteDeBaixo` evita cobrir o player de voz), `anotacoes.js`,
  `exportar-notas.js`, `tts-player.js`.

**readers/** — todo leitor devolve o mesmo formato: `tipo`, `recursos` {tipografia, paginado, busca, sumario,
autoRolagem, destaques, voz}, `montar`, `aplicarConfig`, `sumario`, `irPara`, `progresso`, `irParaFracao`,
`proximaPagina`/`paginaAnterior`, `avancarAuto`, `posicao`/`restaurar`, `buscar`/`irParaResultado`/`limparBusca`,
`ancoraDaSelecao`, `limparSelecao`, `definirDestaques`, `irParaAncora`, `rotuloDaAncora`, `compararAncoras`,
`inicioVoz`, `paragrafosVoz`, `destacarVoz`, `proximoTrechoVoz`/`trechoAnteriorVoz`, `destruir`.
- `leitor-fluxo.js` (tudo que vira HTML), `leitor-pdf.js` (pdf.js 4.10, canvas + camada de texto),
  `leitor-epub.js` (epubjs), `leitor-imagem.js`.
- `conversores.js` — `converterParaHtml(doc, conteudo)` (DOCX via mammoth, ODT/PPTX via JSZip, RTF, MD via marked,
  código via highlight.js, planilha via SheetJS; conteúdo editado tem prioridade), `limparEditado`, `lerTexto`
  (detecta Windows-1252), `lerLivroPlanilha`. Tudo passa pelo DOMPurify.
- `ancoras.js` (posição dos destaques por deslocamento de letras), `busca-texto.js`.

**tts/voz.js** — plugin `@capacitor-community/text-to-speech` no celular, Web Speech no navegador.

**editors/** (fase 5) — `abrir-editor.js`, `editor-texto.js`, `editor-planilha.js`, `formulas.js`,
`planilha-dados.js`. **export/** — `exportar.js`, `html-para-docx.js`, `entregar.js`. Detalhes na ARQUITETURA,
seção "Editores e exportação".

**styles/** — `main.css` (fontes, temas, safe-area), `leitor.css`, `editor.css`.

**Fora do src:** `scripts/patch-android.mjs` (intent-filters + `windowSoftInputMode="adjustResize"`, só aplica uma vez),
`scripts/gerar-icones.mjs`, `scripts/copiar-pdfjs.mjs` (roda no build), `tests/gerar-amostras.mjs` (cria um arquivo
de cada formato em `tests/amostras`), `android-config/` (filtros "Abrir com..." e manifesto de referência).

## 4. Regras que não podem ser quebradas

1. **Offline:** nada busca internet. Fontes, pdf.js, ícones e bibliotecas vão dentro do app. O SheetJS vem do CDN
   oficial só na instalação (`npm ci`), porque a versão do npm tem falhas de segurança.
2. **O arquivo original nunca é apagado:** edição grava `html`/`planilha` ao lado do `blob`.
3. **Todo HTML de arquivo passa pelo DOMPurify** (DOCX, HTML, MD e EPUB podem trazer scripts).
4. **Toque mínimo de 44 px**, `safe-area-inset` em cima e embaixo, campos com 16 px (o navegador não dá zoom).
5. **Toda tela ou folha que abre entra na pilha do Voltar** (`empilharVoltar`) e sai dela ao fechar.
6. **Biblioteca pesada é carregada só quando usada** (`import()` dinâmico): TipTap, docx, html2pdf, SheetJS, epubjs,
   pdf.js, highlight.js. O app abre leve.
7. **Chave de assinatura (.jks) nunca vai para o repositório** (está no `.gitignore`); o release assinado usa
   GitHub Secrets (instruções comentadas no workflow).

## 5. Decisões e armadilhas já resolvidas (não desfazer)

- Capacitor **8** + Node **22** no CI: o Capacitor 9 exige Node 24 e o plugin de voz ainda está na 8.
- pdf.js **4.10**: as versões 5/6 não rodam em WebViews de Androids mais antigos.
- EPUB em rolagem usa o manager "default"; o "continuous" fazia o texto pular.
- Esperas de `requestAnimationFrame` têm tempo-limite (`esperarQuadros` no leitor-fluxo): com o app em segundo plano o
  navegador não desenha e a abertura travava.
- Gaveta com abas: trocar o elemento que está na tela (`areaAtual`), não o original.
- No PDF, `canvas` com `z-index: 1` para o número da página não aparecer por cima.
- **PDF exportado:** regra `img[width="1"][height="1"]{display:inline !important}` durante a geração (ver ARQUITETURA).
  Conteúdo dividido em pedaços de ~7000 px.
- **Planilha:** o campo só grava na célula marcada em `s.edicao`; tocar na célula que já está em edição não fecha o
  teclado; tocar em outra grava a atual antes de trocar.
- Nomes de função importados: o `confirmar` da planilha (gravar célula) colide com o `confirmar` dos modais; no editor
  de planilha o dos modais é importado como `perguntar`.
- **PDF no celular ficava em "Abrindo documento..." para sempre (13/12/2026):** o worker do pdf.js pode carregar
  no WebView e nunca responder; o pdf.js então espera sem fim. Agora `leitor-pdf.js` (`obterWorker`) dá 8 s para o
  worker responder; se não responder, roda o pdf.js na própria página (`globalThis.pdfjsWorker`) e lembra disso por
  7 dias (`localStorage` `docstudio:pdf-sem-worker`). `useWorkerFetch: false` (fontes/cmaps buscados pela página).
  Prazo de 2 min para o PDF abrir e mensagens claras (PDF com senha, danificado). Em `workspace.js` todo leitor tem
  prazo de 3 min (`comPrazo` em `util.js`): nenhum formato fica carregando sem explicar. No erro de PDF/EPUB/imagem o
  botão é "Voltar para a biblioteca" (abrir como texto só mostrava símbolos).
- **"Abrir com..." (13/12/2026):** `lerUrlRecebida` lê o `content://` pelo servidor interno do Capacitor
  (`Capacitor.convertFileSrc` + `fetch`, em binário); o `Filesystem.readFile` em base64 ficou só de reserva (com
  arquivo grande ele travava ou demorava). Os dois têm prazo.
- **Nunca regravar arquivos com `Get-Content`/`Set-Content` do PowerShell 5.1**: estraga os acentos (UTF-8). Usar o
  editor, ou `[IO.File]` com `UTF8Encoding($false)`.

## 6. Limitações conhecidas

- O PDF exportado é imagem (html2canvas): o texto não é selecionável nem pesquisável. A fase 6 pode gerar PDF com
  texto pela impressão nativa do Android.
- Fórmula que aponta para outra aba (`=Planilha1!D6`) mostra `#NOME?`: as fórmulas valem só dentro da própria aba.
  Uma planilha do Excel com esse tipo de fórmula abre, mas essas células mostram `#NOME?` no editor (no leitor
  aparece o valor que o Excel guardou).
- Planilha: até 20.000 linhas e 200 colunas por aba; sem formatação de célula (cor, negrito), sem gráficos.
- Editor de texto: sem fonte/tamanho por trecho, sem cabeçalho/rodapé de página e sem notas de rodapé no DOCX.
- Exportar de PPTX e código: sai como texto (o editor não abre esses formatos).

## 7. Como foi testado (no PC)

```
npm run build
node tests/gerar-amostras.mjs
(copiar tests\amostras para dist\amostras)
npx vite preview --port 4173 --strictPort
```

Navegador do Claude em tela de celular (375×812). Fase 5: formatação, tarefas, tabela, salvamento e reabertura;
exportei PDF, DOCX, HTML, MD, TXT, XLSX, CSV e reimportei no app (DOCX voltou com título, negrito, lista e tabela;
XLSX voltou com as abas e as fórmulas). Planilha: fórmulas, toque para inserir endereço, ordenar, inserir linha
(SOMA se ajustou), desfazer, abas, teclado aberto ao trocar de célula/aba. Motor de fórmulas testado no Node.
Depois do teste: banco do navegador limpo e `dist/amostras` apagada.

**Antes de subir no GitHub (conferido em 12/12/2026):** `npm ci` passa com o `package-lock.json` atual; o build
limpo passa (322 arquivos em `dist`, 9,1 MB); o `patch-android.mjs` foi rodado duas vezes no manifesto real do
template do Capacitor 8 e o XML continuou válido. Para enviar: `Preparar_Para_GitHub.bat` monta `para-o-github/`
(65 arquivos; o site aceita até 100 por envio e não lê o `.gitignore`; só o `public/pdfjs` já teria 185 arquivos).

**Primeiro envio (12/12/2026), repositório `Donigis/DocStudioDoniPRO`:** o site do GitHub não envia arquivos que
começam com ponto; o `build-apk.yml` foi criado pelo site. A 1ª compilação falhou no passo
`android-actions/setup-android@v3` (sem ver o log: precisa estar logado). Esse passo foi trocado por um que só
confere o SDK que já vem na máquina ubuntu do GitHub; `setup-java` foi para v5 (aviso do próprio GitHub).
Depois disso o APK compilou e instalou. 1º defeito no celular: PDF ficava carregando sem abrir (corrigido, seção 5).
Teste no PC: worker falso que nunca responde → abre em ~9 s pelo modo na página, e em ~1 s das outras vezes;
worker normal → abre normal; PDF danificado → mensagem de erro, sem carregando preso.

## 8. O que falta testar no celular (antes da fase 6)

1. O GitHub Actions compila o APK (círculo verde) e o APK instala.
2. "Abrir com..." a partir do WhatsApp/Arquivos para PDF, EPUB, DOCX, XLSX, TXT.
3. Botão/gesto Voltar fecha folha → leitor/editor → biblioteca, sem sair do app por engano.
4. Leitor: PDF grande, EPUB, tema escuro, modo páginas, tela cheia, voz em português (pode pedir para instalar a voz).
5. Editor de texto: a barra fica logo acima do teclado e não some; os botões não fecham o teclado; texto salva ao
   sair e ao trocar de app.
6. Planilha: digitar, Enter desce, tocar em células com o teclado aberto, fórmulas, abas.
7. Exportar: "Salvar no aparelho" grava em Documentos; "Compartilhar" abre WhatsApp/Drive; o PDF não sai em branco;
   o DOCX abre no Word/WPS do celular; o XLSX abre no Excel/Planilhas.

## 9. Fase 6 (próxima): estúdio de impressão

- `window.print()` não funciona no WebView do Capacitor: precisa de uma ponte nativa. Caminho previsto: o Android
  tem `WebView.createPrintDocumentAdapter` + `PrintManager` (abre a tela de impressão do sistema, que também salva
  em PDF **com texto de verdade**). Falta decidir entre um plugin pronto ou uma classe Java própria copiada para o
  `android/` pelo `patch-android.mjs` (a pasta `android/` é recriada no CI).
- Estúdio: tamanho de papel (A4, Carta, A5, Ofício, bobina 80/58 mm), margens, escala, orientação, cabeçalho/rodapé
  com número de página, prévia. Configuração gravada no banco (`config`, chave de impressão).
- Impressora térmica Bluetooth só funciona se a marca tiver serviço de impressão no Android (ex.: app do fabricante);
  o app usa o que o sistema oferecer.
- Arquivos previstos: `src/print/estudio-impressao.js`, `src/styles/impressao.css`, a ponte nativa e a ligação no
  menu ⋮ do leitor e dos editores.
