# DocStudio PRO — Arquitetura e roteiro

Projeto separado do PDV. Pasta: `C:\Users\doniz\Desktop\DocStudioPRO`.

## Decisões técnicas

| Tema | Escolha | Motivo |
|---|---|---|
| Build | Vite 8, saída padrão em `dist/` | Separa as bibliotecas pesadas em arquivos (chunks) carregados só quando precisa |
| CSS | Tailwind 3.4 + PostCSS | O pedido usa `tailwind.config.js`, formato do Tailwind 3 |
| Android | Capacitor **8** + Java 21 | O Capacitor 9 exige Node 24, e o plugin de voz ainda está na versão 8 |
| Node no CI | **22** | Não dá para usar o Node 20: o `@capacitor/cli` 8 exige Node 22 ou mais novo |
| Banco | Dexie 4 (IndexedDB) | Guarda arquivos grandes (Blob), progresso, marcadores e notas |
| Editor | TipTap 3 | No lugar do `execCommand`, que está obsoleto |
| PDF | pdfjs-dist 4.10 | Funciona em WebViews de Androids mais antigos (as versões 5 e 6 exigem um Chrome mais novo) |
| EPUB | epubjs 0.3.93 | Sumário, paginação e localizações (CFI) |
| Planilhas | SheetJS 0.20.3 (vem do CDN oficial **na instalação**; no app não usa internet) | A versão do npm (0.18) tem falhas de segurança conhecidas |
| HTML de arquivos | DOMPurify | DOCX, HTML, MD e EPUB podem trazer scripts. Tudo é limpo antes de aparecer na tela |
| Exportação | `docx` (DOCX real), `html2pdf.js` (PDF), `turndown` (MD), SheetJS (XLSX/CSV) | |
| Ícones | lucide 1.x (só os ícones usados entram no build) | |
| Fontes | @fontsource: Inter, Merriweather, JetBrains Mono, OpenDyslexic | Ficam dentro do app, sem buscar nada na internet |

## Árvore final do repositório

```
DocStudioPRO/
├── .github/workflows/build-apk.yml      # CI: build → android → APK → Artifacts/Releases      [FASE 1 ✓]
├── android-config/
│   ├── intent-filters.xml               # filtros "Abrir com..." aplicados no manifesto          [FASE 1 ✓]
│   └── AndroidManifest.referencia.xml   # como o manifesto fica no fim                          [FASE 1 ✓]
├── public/icone.svg                     # origem única do ícone e do splash                     [FASE 1 ✓]
├── scripts/
│   ├── patch-android.mjs                # injeta os intent-filters                              [FASE 1 ✓]
│   ├── gerar-icones.mjs                 # SVG → assets/*.png para o @capacitor/assets           [FASE 1 ✓]
│   ├── copiar-pdfjs.mjs                 # fontes e cmaps do pdf.js → public/pdfjs (roda no build) [FASE 3 ✓]
│   └── preparar-github.mjs              # monta para-o-github/ só com o que vai para o repositório (Preparar_Para_GitHub.bat)
├── tests/gerar-amostras.mjs             # cria arquivos de teste de todos os formatos em tests/amostras [FASE 3 ✓]
├── src/
│   ├── main.js                          # entrada: tema, biblioteca, Voltar, "Abrir com..."       [FASE 2 ✓]
│   ├── styles/
│   │   ├── main.css                     # fontes locais, 5 temas, safe-area, filtros de luz     [FASE 1 ✓]
│   │   ├── leitor.css                   # barras, tipografia de leitura, paginação, PDF, EPUB    [FASE 3 ✓]
│   │   ├── editor.css                   # tela dos editores, barra de ferramentas, grade da planilha [FASE 5 ✓]
│   │   └── impressao.css                # estúdio e @media print                                [FASE 6]
│   ├── core/
│   │   ├── plataforma.js                # Capacitor: voltar, status bar, splash, tela cheia     [FASE 3 ✓]
│   │   ├── estado.js                    # estado global + eventos (pub/sub)                     [FASE 2 ✓]
│   │   ├── util.js                      # escapeHtml, sanitizar, formatar data/tamanho          [FASE 2 ✓]
│   │   ├── icones.js                    # registro dos ícones lucide usados                     [FASE 3 ✓]
│   │   ├── config-leitura.js            # fonte, tamanho, linha, letras, margem, modo (gravado no banco) [FASE 3 ✓]
│   │   ├── tema.js                      # temas, brilho, luz azul                               [FASE 2 ✓]
│   │   ├── arquivos-nativos.js          # abrir content:// ("Abrir com..."), salvar e compartilhar [FASE 2 ✓]
│   │   └── detectar-formato.js          # extensão/MIME → leitor certo                          [FASE 2 ✓]
│   ├── storage/
│   │   ├── banco.js                     # Dexie: documentos, blobs, progresso, marcadores, notas, pastas [FASE 2 ✓]
│   │   └── autosave.js                  # salvamento automático com debounce                    [FASE 2 ✓]
│   ├── ui/
│   │   ├── home.js                      # biblioteca: recentes, favoritos, pastas, busca        [FASE 2 ✓]
│   │   ├── importar.js                  # seletor, arrastar e soltar, "Abrir com..."             [FASE 2 ✓]
│   │   ├── workspace.js                 # documento aberto: barras, progresso, foco, tela cheia, posição [FASE 3 ✓]
│   │   ├── modais.js                    # modal, gaveta, folha inferior (ligados ao Voltar)     [FASE 2 ✓]
│   │   ├── toast.js / carregando.js                                                             [FASE 2 ✓]
│   │   ├── painel-leitura.js            # tema, fonte, tamanho, linha, letras, margem, alinhamento [FASE 3 ✓]
│   │   ├── sumario.js                   # gaveta com abas: Sumário, Notas, Marcadores            [FASE 4 ✓]
│   │   ├── auto-rolagem.js              # leitura automática (teleprompter) com velocidade       [FASE 3 ✓]
│   │   ├── busca.js                     # busca com maiúsculas e palavra inteira (sem acento)    [FASE 3 ✓]
│   │   ├── selecao.js                   # menu flutuante: 4 cores, nota, copiar, pesquisar o termo [FASE 4 ✓]
│   │   ├── anotacoes.js                 # destaques, notas e marcadores (banco + abas da gaveta)  [FASE 4 ✓]
│   │   ├── exportar-notas.js            # anotações → .md, .txt ou PDF (salvar ou compartilhar)    [FASE 4 ✓]
│   │   └── tts-player.js                # player de voz: parágrafo, velocidade, tom, voz          [FASE 4 ✓]
│   ├── readers/
│   │   ├── leitor-fluxo.js              # TXT, HTML, RTF, MD, código, DOCX, ODT, PPTX, planilha: rolagem/páginas [FASE 3 ✓]
│   │   ├── busca-texto.js               # expressão de busca (acentos, palavra inteira) e marcação [FASE 3 ✓]
│   │   ├── ancoras.js                   # âncoras por deslocamento de letras, envolver/remover destaques, texto p/ voz [FASE 4 ✓]
│   │   ├── leitor-pdf.js                # canvas + camada de texto + busca + outline + zoom     [FASE 3 ✓]
│   │   ├── leitor-epub.js               # epubjs: paginado/rolagem, TOC, CFI, temas, busca      [FASE 3 ✓]
│   │   ├── leitor-imagem.js             # zoom, giro                                            [FASE 3 ✓]
│   │   └── conversores.js               # docx/odt/pptx/rtf/md/csv/xlsx → HTML limpo            [FASE 3 ✓]
│   ├── tts/
│   │   └── voz.js                       # @capacitor-community/text-to-speech (Web Speech no navegador) [FASE 4 ✓]
│   ├── editors/
│   │   ├── abrir-editor.js              # quem abre o documento (leitor ou editor) e o que é editável [FASE 5 ✓]
│   │   ├── editor-texto.js              # TipTap + barra de ferramentas em cima do teclado      [FASE 5 ✓]
│   │   ├── editor-planilha.js           # grade virtual, barra de fórmula, abas, linhas/colunas, ordenar [FASE 5 ✓]
│   │   ├── formulas.js                  # motor de fórmulas em português (SOMA, SE, SOMASE...)   [FASE 5 ✓]
│   │   └── planilha-dados.js            # formato da planilha, ler xlsx/ods/csv, gerar xlsx/csv/HTML [FASE 5 ✓]
│   ├── export/
│   │   ├── exportar.js                  # menu de formatos: PDF, DOCX, HTML, MD, TXT, XLSX, CSV  [FASE 5 ✓]
│   │   ├── html-para-docx.js            # HTML → Word de verdade (biblioteca docx)               [FASE 5 ✓]
│   │   └── entregar.js                  # pergunta: salvar em Documentos ou compartilhar        [FASE 5 ✓]
│   └── print/
│       └── estudio-impressao.js         # A4, Carta, A5, Ofício, 80/58 mm, margens, escala…     [FASE 6]
├── capacitor.config.ts                                                                          [FASE 1 ✓]
├── index.html                                                                                   [FASE 1 ✓]
├── package.json / package-lock.json                                                             [FASE 1 ✓]
├── postcss.config.js / tailwind.config.js / vite.config.js                                      [FASE 1 ✓]
└── README.md                                                                                    [FASE 1 ✓]
```

## Banco (Dexie, `docstudio_pro` versão 1) — feito na fase 2

Regras: `pastaId` 0 = sem pasta; `favorito` 0/1 (o IndexedDB não indexa true/false); o mesmo arquivo (nome + tamanho,
campo `impressao`) reaproveita o registro, para o progresso e as notas continuarem. O conteúdo editado (`html`/`planilha`)
nunca apaga o `blob` original. Excluir um documento apaga também a posição, os marcadores e as anotações dele.

```
documentos:  id, nome, nomeBusca, ext, tipo, grupo, rotulo, mime, linguagem, tamanho, pastaId, favorito, progresso,
             paginaAtual, paginasTotal, origem, editado, impressao, criadoEm, atualizadoEm, abertoEm
conteudos:   docId, blob (arquivo original) | html (doc editado) | planilha (JSON)
posicoes:    docId, modo (fluxo | pdf | epub), bloco | pagina+dentro | cfi, fracao, atualizadoEm
marcadores:  ++id, docId, rotulo, posicao, criadoEm
anotacoes:   ++id, docId, cor, texto, nota, local, criadoEm,
             ancora = {tipo:'fluxo', blocoInicio, inicio, blocoFim, fim} | {tipo:'pdf', pagina, inicio, fim} | {tipo:'epub', cfi}
pastas:      ++id, nome, cor
config:      chave ("leitura" = tipografia e modo; "epub-loc:<id>" = posições do EPUB; "voz" = velocidade, tom, voz; impressão na fase 6)
```

## Fases

1. **Arquitetura + configs + CI** ✓ (gera um APK com a tela de verificação)
2. Núcleo + banco + biblioteca (home) + abrir arquivos (seletor e "Abrir com...") ✓
3. Leitores (HTML/TXT/MD/código/DOCX/ODT/PPTX/RTF/planilhas, PDF, EPUB, imagem) + painel de leitura + paginação + sumário + progresso + busca + leitura automática ✓
4. Seleção, destaques, notas, marcadores, painel de anotações e exportação das notas, voz (TTS) com destaque sincronizado ✓
5. Editor TipTap + planilhas + exportação (DOCX real, PDF, HTML, MD, TXT, XLSX, CSV) + compartilhar ✓
6. Estúdio de impressão PRO (próxima)

O estado de cada fase, o que foi testado e o que falta testar no celular estão em `ESTADO-DO-PROJETO.md`.

## Leitura e voz (fase 4) — como os leitores conversam com a tela

Cada leitor expõe, além do que a fase 3 pede: `ancoraDaSelecao()`, `limparSelecao()`, `definirDestaques(lista)`,
`irParaAncora(ancora, id)`, `rotuloDaAncora`, `compararAncoras` e, para a voz, `inicioVoz()`, `paragrafosVoz()`,
`destacarVoz(i)`, `proximoTrechoVoz()` / `trechoAnteriorVoz()`. O "trecho" da voz é o documento inteiro (fluxo),
uma página (PDF) ou um capítulo (EPUB): no fim de um trecho o player passa sozinho para o próximo.
Destaques no fluxo e no PDF são `<span class="destaque">` (a busca continua achando dentro deles); no EPUB são
anotações SVG do epubjs, redesenhadas a cada troca de modo.
## Editores e exportação (fase 5)

**Quem abre o quê** (`editors/abrir-editor.js`):
- `podeEditar(doc)`: texto, markdown, html, rtf, docx, odt e planilha. PDF, EPUB, imagem, PPTX e código só abrem no leitor.
- `abrirNoModoCerto(id)` (toque no cartão da biblioteca): documento criado no app (`origem: "novo"`) abre no editor; arquivo
  recebido abre no leitor. O menu ⋮ do cartão e o do leitor têm "Editar" e "Exportar / compartilhar".
- `abrirEditor(id)`: texto usa `conteudos.html`; se ainda não foi editado, converte o arquivo original com
  `converterParaHtml`. Planilha usa `conteudos.planilha`; se não existe, lê o arquivo com `planilhaDeArquivo`.
- `estado.tela` vale `"editor"` enquanto um editor está aberto. Voltar (botão ou gesto) fecha o editor pela pilha
  `empilharVoltar`, gravando antes o que estiver pendente.

**Gravação:** o editor nunca apaga o arquivo original. `salvarConteudoEditado(id, {html})` ou `{planilha}` grava a versão
editada ao lado do `blob` (o leitor e a exportação usam a versão editada; "Arquivo original" no menu de exportação
entrega o arquivo como veio). Salvamento automático com `criarAutoSave`: 1 s no texto, 0,9 s na planilha, e na hora
ao sair, ao ir para segundo plano ou ao trocar de tela.

**Editor de texto** (`editor-texto.js`, TipTap 3): StarterKit (títulos 1–3, link sem abrir no toque, desfazer com
300 passos), Highlight multicor, TextStyle + Color, TextAlign, TableKit (sem redimensionar), Image (base64), TaskList +
TaskItem, Placeholder, CharacterCount. A barra fica embaixo, em cima do teclado (`--teclado` vem do
`visualViewport`; no Android o manifesto usa `windowSoftInputMode="adjustResize"`, aplicado pelo `patch-android.mjs`).
Os botões da barra e dos painéis cancelam o `pointerdown`/`mousedown` para o teclado não fechar. Imagem maior que
400 KB é reduzida para no máximo 1600 px (JPEG 85%).
O HTML gravado passa por `limparEditado` (conversores.js) antes de ir ao leitor e à exportação: só ficam os estilos
`text-align`, `color` e `background-color`; tarefas viram "☑ "/"☐ " em `li.tarefa`; `<mark>` vira
`span.marca-texto`.

**Planilha** (`editor-planilha.js` + `formulas.js` + `planilha-dados.js`):
- Formato gravado: `{ ordem: ["Planilha1", ...], abas: { nome: string[][] }, larguras: { nome: { coluna: px } } }`.
  A célula guarda o texto digitado. Fórmula começa com "=", usa ";" entre argumentos e vírgula decimal.
  Limites: 20.000 linhas e 200 colunas por aba (arquivo maior abre cortado, com aviso; o original fica inteiro).
- Grade virtual (só desenha as linhas visíveis; linha de 36 px), barra de fórmula com o endereço (toque = "ir para"),
  fx (lista de funções com exemplo) e Σ (AutoSoma). Escrevendo uma fórmula, tocar numa célula insere o endereço.
- **Regra de segurança da edição:** o campo da barra só grava na célula em que a edição começou (`s.edicao` =
  aba + linha + coluna, marcada em `comecarEdicao` e no `focus`). Sem isso, trocar de aba ou tocar em outra célula
  com o teclado aberto gravava o texto na célula errada (apagou a A1 num teste).
- Linhas e colunas: inserir/excluir ajustam as fórmulas (`ajustarReferencias`; referência apagada vira `#REF!`) e as
  larguras. Ordenar pela coluna deixa a linha 1 fixa, números antes de textos e vazias no fim; as fórmulas da linha
  são deslocadas (`deslocarReferencias`). Desfazer/refazer guarda até 80 fotos.
- Motor (`criarCalculador(linhas)`): cache, detecção de ciclo (`#CICLO!`), erros `#VALOR!`, `#DIV/0!`, `#REF!`,
  `#NOME?`, `#ERRO!`, `#N/D`. Nomes em português são traduzidos para os internos em inglês por `NOMES_FUNCOES`
  (SOMA→SUM, SE→IF, CONT.SE→COUNTIF...). Aceita `A:A` (coluna inteira) e datas dd/mm/aaaa (`DataSerial`).
- Excel: ao gerar, `formulaParaExcel` traduz para inglês com "," e ponto decimal, e grava o resultado calculado junto;
  números com casas ("24,90") recebem o formato "0.00"; código com zero na frente ("0123") fica texto; dd/mm/aaaa vira
  data. Ao ler, `formulaDoExcel` traduz de volta (SUM→SOMA, "," → ";", 1.5 → 1,5) e o formato "0.00" mantém as casas.

**Exportação** (`export/exportar.js` → `exportarDocumento(id, {acao, aba})`):
- Texto: PDF, Word (.docx), página web (.html completa com CSS), Markdown (turndown com tabela, ~~tachado~~ e ==marca==),
  texto (.txt com BOM e CRLF) e o arquivo original. Planilha: Excel (todas as abas), CSV (a aba aberta, ";" e BOM),
  PDF em folha deitada e o original. PDF, EPUB e imagem entregam direto o arquivo.
- Depois de gerar, `entregarArquivo` pergunta "Salvar no aparelho (Documentos)" ou "Compartilhar"; com `acao`
  já definida, vai direto.
- PDF (`gerarPdfDeHtml`): html2pdf (html2canvas + jsPDF), A4, margens 12/15 mm. O conteúdo é medido e dividido em
  pedaços de até ~7000 px (tabela e código altos são partidos; a tabela repete o cabeçalho), porque um canvas grande
  demais sai em branco no celular. **Correção obrigatória:** durante a geração entra a regra
  `img[width="1"][height="1"] { display: inline !important }`. O html2canvas mede a letra com uma imagem 1×1 e o
  Tailwind deixa toda `img` em bloco; sem a regra, todo o texto do PDF sai mais baixo que os fundos (marca-texto e
  células fora do lugar). O PDF gerado é imagem: o texto não é selecionável.
- Word (`html-para-docx.js`): títulos, negrito/itálico/sublinhado/tachado, cor, marca-texto (sombreamento), links,
  listas com níveis (numeradas recomeçam a cada lista), citação (recuo + borda), código (Consolas), linha divisória,
  tabelas com células juntadas e cabeçalho repetido, imagens (WEBP/SVG viram PNG). Tabela ou citação dentro de um item
  de lista vira bloco logo abaixo do item.