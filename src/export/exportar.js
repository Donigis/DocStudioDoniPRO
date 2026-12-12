// Exportar documento: PDF, Word (.docx de verdade), página web (.html), Markdown, texto (.txt);
// planilha: Excel (.xlsx com fórmulas), CSV e PDF. Depois pergunta se salva no aparelho ou compartilha.
// Também entrega o arquivo original (como veio) quando existe.
import { escapeHtml, nomeSemExtensao } from "../core/util.js";
import { obterDocumento, obterConteudo } from "../storage/banco.js";
import { menuAcoes } from "../ui/modais.js";
import { mostrarToast } from "../ui/toast.js";
import { comCarregando } from "../ui/carregando.js";
import { entregarArquivo } from "./entregar.js";

const TIPOS_TEXTO = new Set(["texto", "markdown", "html", "rtf", "docx", "odt", "pptx", "codigo"]);

// ---------------------------------------------------------------------------------------------------------------
// ESTILO DOS ARQUIVOS GERADOS (claro, para papel)
// ---------------------------------------------------------------------------------------------------------------

function cssDocumento(escopo) {
  const s = escopo ? `${escopo} ` : "";
  return `
    ${escopo || "body"} { font-family: Georgia, "Times New Roman", serif; color: #111827; line-height: 1.6; font-size: 12pt;
      background: #fff; overflow-wrap: break-word; }
    ${s}h1, ${s}h2, ${s}h3, ${s}h4 { font-family: Arial, Helvetica, sans-serif; line-height: 1.25; margin: 1em 0 .45em; }
    ${s}h1 { font-size: 20pt; } ${s}h2 { font-size: 16pt; } ${s}h3 { font-size: 13.5pt; }
    ${s}p { margin: 0 0 .7em; }
    ${s}ul, ${s}ol { padding-left: 1.6em; margin: 0 0 .7em; }
    ${s}ul { list-style: disc; } ${s}ol { list-style: decimal; }
    ${s}li.tarefa { list-style: none; margin-left: -1.2em; }
    ${s}a { color: #1d4ed8; }
    ${s}blockquote { border-left: 4px solid #2563eb; margin: 1em 0; padding: .1em 0 .1em 1em; color: #475569; font-style: italic; }
    ${s}pre { font-family: Consolas, "Courier New", monospace; font-size: 9.5pt; background: #f3f4f6; padding: .8em 1em;
      border-radius: 6px; white-space: pre-wrap; }
    ${s}code { font-family: Consolas, "Courier New", monospace; font-size: .9em; }
    ${s}hr { border: 0; border-top: 1px solid #cbd5e1; margin: 1.4em 0; }
    ${s}img { max-width: 100%; height: auto; }
    ${s}table { border-collapse: collapse; margin: 0 0 1em; font-size: 10.5pt; width: 100%; }
    ${s}table.planilha { width: auto; }
    ${s}th, ${s}td { border: 1px solid #94a3b8; padding: .3em .55em; vertical-align: top; text-align: left; }
    ${s}th { background: #f1f5f9; font-weight: 700; }
    ${s}td.num { text-align: right; font-variant-numeric: tabular-nums; }
    ${s}.marca-texto { border-radius: 2px; }
    ${s}.aviso-leitor { color: #64748b; font-size: 9pt; }
    ${s}.tabela-rolavel { overflow: visible; }
  `;
}

export function documentoHtmlCompleto(titulo, corpo) {
  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="generator" content="DocStudio PRO">
<title>${escapeHtml(titulo)}</title>
<style>
body { max-width: 46em; margin: 2em auto; padding: 0 1.2em; }
${cssDocumento("")}
</style>
</head>
<body>
${corpo}
</body>
</html>
`;
}

// ---------------------------------------------------------------------------------------------------------------
// PDF (html2pdf), em pedaços: um documento longo num canvas só passa do limite do celular e sai em branco
// ---------------------------------------------------------------------------------------------------------------

const PAPEIS = {
  retrato: { formato: "a4", orientacao: "portrait", larguraMm: 180, alturaMm: 273 },
  paisagem: { formato: "a4", orientacao: "landscape", larguraMm: 267, alturaMm: 186 }
};
const ALTURA_MAX_PEDACO = 7000; // px de conteúdo por canvas (≈ 7 páginas)

async function esperarImagens(raiz) {
  await Promise.all(Array.from(raiz.querySelectorAll("img")).map((img) => (img.complete ? null
    : new Promise((r) => {
      img.onload = r;
      img.onerror = r;
    }))));
}

/** Divide uma tabela alta em tabelas menores medindo as linhas (já desenhadas no medidor). */
function partesDaTabela(tabela) {
  const linhas = Array.from(tabela.querySelectorAll("tr")).filter((tr) => tr.closest("table") === tabela);
  const cabecalho = linhas.length && Array.from(linhas[0].children).every((c) => c.nodeName === "TH") ? linhas[0] : null;
  const alturaCab = cabecalho ? cabecalho.getBoundingClientRect().height : 0;
  const partes = [];
  let atual = [];
  let altura = alturaCab;
  const fechar = () => {
    if (!atual.length) return;
    partes.push({
      html: `<table>${cabecalho ? cabecalho.outerHTML : ""}${atual.join("")}</table>`,
      altura
    });
    atual = [];
    altura = alturaCab;
  };
  for (const tr of linhas) {
    if (tr === cabecalho) continue;
    const h = tr.getBoundingClientRect().height;
    if (atual.length && altura + h > ALTURA_MAX_PEDACO * 0.9) fechar();
    atual.push(tr.outerHTML);
    altura += h;
  }
  fechar();
  return partes;
}

/** Mede os blocos e agrupa em pedaços que cabem num canvas. */
async function dividirEmPedacos(html, larguraMm) {
  const medidor = document.createElement("div");
  medidor.className = "exportacao-pdf";
  medidor.style.cssText = `position:fixed; left:-10000px; top:0; width:${larguraMm}mm; visibility:hidden;`;
  medidor.innerHTML = `<style>${cssDocumento(".exportacao-pdf")}</style>${html}`;
  document.body.appendChild(medidor);
  try {
    await esperarImagens(medidor);
    // Tabela ou código maior que um pedaço: divide em partes (a tabela repete a linha de títulos)
    const blocos = [];
    for (const el of Array.from(medidor.children)) {
      if (el.nodeName === "STYLE") continue;
      const alturaEl = el.getBoundingClientRect().height;
      const tabelaDentro = el.nodeName === "TABLE" ? el : el.querySelector(":scope > table");
      if (alturaEl > ALTURA_MAX_PEDACO && tabelaDentro) {
        blocos.push(...partesDaTabela(tabelaDentro));
      } else if (alturaEl > ALTURA_MAX_PEDACO && el.nodeName === "PRE") {
        const linhasCodigo = el.textContent.split("\n");
        const porParte = Math.max(20, Math.floor(linhasCodigo.length * (ALTURA_MAX_PEDACO * 0.8) / alturaEl));
        for (let i = 0; i < linhasCodigo.length; i += porParte) {
          blocos.push({ html: `<pre>${escapeHtml(linhasCodigo.slice(i, i + porParte).join("\n"))}</pre>`,
            altura: ALTURA_MAX_PEDACO * 0.8 });
        }
      } else {
        blocos.push({ html: el.outerHTML, altura: alturaEl });
      }
    }
    const pedacos = [];
    let atual = [];
    let altura = 0;
    for (const bloco of blocos) {
      const h = bloco.altura + 16;
      if (atual.length && altura + h > ALTURA_MAX_PEDACO) {
        pedacos.push(atual.join(""));
        atual = [];
        altura = 0;
      }
      atual.push(bloco.html);
      altura += h;
    }
    if (atual.length) pedacos.push(atual.join(""));
    return pedacos.length ? pedacos : [html];
  } finally {
    medidor.remove();
  }
}

/**
 * @param {string} html  corpo
 * @param {{ papel?: "retrato"|"paisagem" }} opcoes
 * @returns {Promise<Blob>}
 */
export async function gerarPdfDeHtml(html, { papel = "retrato" } = {}) {
  const { default: html2pdf } = await import("html2pdf.js");
  const p = PAPEIS[papel] || PAPEIS.retrato;
  const pedacos = await dividirEmPedacos(html, p.larguraMm);
  const embrulhar = (trecho) => `<div class="exportacao-pdf" style="width:${p.larguraMm}mm; background:#fff">
    <style>${cssDocumento(".exportacao-pdf")}</style>${trecho}</div>`;
  const opcoes = {
    margin: [12, 15, 12, 15],
    image: { type: "jpeg", quality: 0.93 },
    html2canvas: { scale: 2, backgroundColor: "#ffffff", useCORS: false, logging: false },
    jsPDF: { unit: "mm", format: p.formato, orientation: p.orientacao },
    pagebreak: { mode: ["css", "legacy"], avoid: ["tr", "img", "h1", "h2", "h3", "pre", "blockquote", "li"] }
  };
  // O html2canvas mede a linha de base da letra com uma imagem 1×1 "em linha". O Tailwind deixa toda <img> em
  // bloco: a imagem desce uma linha, a medida sai errada e todo o texto é desenhado mais baixo que os fundos
  // (marca-texto fora do lugar). Durante a geração, essa imagem de medida volta a ficar em linha.
  const correcao = document.createElement("style");
  correcao.textContent = "img[width=\"1\"][height=\"1\"] { display: inline !important; }";
  document.head.appendChild(correcao);
  try {
    let trabalho = html2pdf().set(opcoes).from(embrulhar(pedacos[0])).toPdf();
    for (const trecho of pedacos.slice(1)) {
      trabalho = trabalho.get("pdf").then((pdf) => pdf.addPage()).from(embrulhar(trecho)).toContainer().toCanvas().toPdf();
    }
    return await trabalho.outputPdf("blob");
  } finally {
    correcao.remove();
  }
}

// ---------------------------------------------------------------------------------------------------------------
// MARKDOWN E TEXTO
// ---------------------------------------------------------------------------------------------------------------

function tabelaMarkdown(tabela) {
  const linhas = Array.from(tabela.querySelectorAll("tr")).filter((tr) => tr.closest("table") === tabela)
    .map((tr) => Array.from(tr.children).filter((c) => c.nodeName === "TD" || c.nodeName === "TH")
      .map((c) => c.textContent.replace(/\s+/g, " ").trim().replace(/\|/g, "\\|")));
  if (!linhas.length) return "";
  const colunas = Math.max(...linhas.map((l) => l.length));
  const completar = (l) => [...l, ...Array(colunas - l.length).fill("")];
  const cab = completar(linhas[0]);
  const corpo = linhas.slice(1).map(completar);
  return `\n\n| ${cab.join(" | ")} |\n| ${cab.map(() => "---").join(" | ")} |\n` +
    corpo.map((l) => `| ${l.join(" | ")} |`).join("\n") + "\n\n";
}

export async function htmlParaMarkdown(html) {
  const { default: TurndownService } = await import("turndown");
  const td = new TurndownService({
    headingStyle: "atx", bulletListMarker: "-", codeBlockStyle: "fenced", emDelimiter: "*", strongDelimiter: "**"
  });
  td.addRule("tachado", { filter: ["del", "s", "strike"], replacement: (c) => `~~${c}~~` });
  td.addRule("tabela", { filter: "table", replacement: (_, no) => tabelaMarkdown(no) });
  td.addRule("marcaTexto", {
    filter: (no) => no.nodeName === "MARK" || (no.nodeName === "SPAN" && no.classList.contains("marca-texto")),
    replacement: (c) => (c.trim() ? `==${c}==` : c)
  });
  td.addRule("sublinhado", { filter: ["u", "ins"], replacement: (c) => c });
  return `${td.turndown(html).trim()}\n`;
}

/** Texto puro: parágrafos com linha em branco, listas com • e 1., tabelas com tabulação. */
export function htmlParaTexto(html) {
  const modelo = document.createElement("template");
  modelo.innerHTML = html;
  const linhas = [];
  let atual = "";
  const quebrar = (extra = false) => {
    if (atual.trim() || extra) linhas.push(atual.replace(/[ \t]+$/g, ""));
    atual = "";
  };
  const linhaEmBranco = () => {
    quebrar();
    if (linhas.length && linhas[linhas.length - 1] !== "") linhas.push("");
  };
  function andar(no, prefixoLista = "") {
    for (const filho of Array.from(no.childNodes)) {
      if (filho.nodeType === 3) {
        atual += filho.nodeValue.replace(/\s+/g, " ");
        continue;
      }
      if (filho.nodeType !== 1) continue;
      const tag = filho.nodeName;
      if (tag === "BR") quebrar(true);
      else if (/^H[1-6]$/.test(tag)) {
        linhaEmBranco();
        atual = filho.textContent.trim();
        quebrar();
        if (tag === "H1" || tag === "H2") linhas.push((tag === "H1" ? "=" : "-").repeat(Math.min(60, atual.length || linhas[linhas.length - 1].length)));
        linhaEmBranco();
      } else if (tag === "P" || tag === "DIV" || tag === "BLOCKQUOTE" || tag === "FIGURE") {
        quebrar();
        if (tag === "BLOCKQUOTE") {
          const sub = htmlParaTexto(filho.innerHTML).trim().split(/\r?\n/).map((l) => `  > ${l}`);
          linhas.push(...sub);
          linhaEmBranco();
          continue;
        }
        andar(filho, prefixoLista);
        if (prefixoLista) quebrar();
        else linhaEmBranco();
      } else if (tag === "UL" || tag === "OL") {
        quebrar();
        let n = 0;
        for (const li of Array.from(filho.children)) {
          if (li.nodeName !== "LI") continue;
          n++;
          const marcador = tag === "OL" ? `${n}. ` : (li.textContent.trim().startsWith("☑") || li.textContent.trim().startsWith("☐") ? "" : "• ");
          atual = `${prefixoLista}${marcador}`;
          andar(li, `${prefixoLista}   `);
          quebrar();
        }
        if (!prefixoLista) linhaEmBranco();
      } else if (tag === "PRE") {
        quebrar();
        linhas.push(...filho.textContent.replace(/\n$/, "").split("\n").map((l) => `    ${l}`));
        linhaEmBranco();
      } else if (tag === "TABLE") {
        quebrar();
        for (const tr of Array.from(filho.querySelectorAll("tr"))) {
          if (tr.closest("table") !== filho) continue;
          linhas.push(Array.from(tr.children).map((c) => c.textContent.replace(/\s+/g, " ").trim()).join("\t"));
        }
        linhaEmBranco();
      } else if (tag === "HR") {
        linhaEmBranco();
        linhas.push("—".repeat(30));
        linhaEmBranco();
      } else if (tag === "IMG") {
        const alt = filho.getAttribute("alt");
        atual += alt ? `[imagem: ${alt}]` : "[imagem]";
      } else if (tag === "LABEL" || tag === "INPUT" || tag === "SCRIPT" || tag === "STYLE") {
        // nada
      } else {
        andar(filho, prefixoLista);
      }
    }
  }
  andar(modelo.content);
  quebrar();
  while (linhas.length && linhas[linhas.length - 1] === "") linhas.pop();
  while (linhas.length && linhas[0] === "") linhas.shift();
  return `${linhas.join("\r\n")}\r\n`;
}

// ---------------------------------------------------------------------------------------------------------------
// MENU DE EXPORTAÇÃO
// ---------------------------------------------------------------------------------------------------------------

function tipoDeConteudo(doc, conteudo) {
  if (conteudo.planilha || doc.tipo === "planilha") return "planilha";
  if (conteudo.html != null || TIPOS_TEXTO.has(doc.tipo)) return "texto";
  return "outro";
}

async function htmlDoDocumento(doc, conteudo) {
  const { converterParaHtml } = await import("../readers/conversores.js");
  const r = await converterParaHtml(doc, conteudo);
  return r.html;
}

async function planilhaDoDocumento(conteudo, doc) {
  if (conteudo.planilha) return conteudo.planilha;
  const { planilhaDeArquivo } = await import("../editors/planilha-dados.js");
  return (await planilhaDeArquivo(conteudo.blob, doc.ext)).planilha;
}

function gerarEEntregar(titulo, nome, gerar, acao) {
  return async () => {
    try {
      const blob = await comCarregando(titulo, "Tudo no seu aparelho, sem internet", gerar);
      await entregarArquivo(blob, nome, { acao, titulo: "Compartilhar documento" });
    } catch (erro) {
      console.error(`${titulo}:`, erro);
      mostrarToast(`Não deu para gerar o arquivo: ${(erro && erro.message) || erro}`, "erro", 5000);
    }
  };
}

/**
 * Abre o menu de formatos do documento.
 * @param {string} id
 * @param {{ acao?: "salvar"|"compartilhar"|null, aba?: string|null }} opcoes
 */
export async function exportarDocumento(id, { acao = null, aba = null } = {}) {
  const [doc, conteudo] = await Promise.all([obterDocumento(id), obterConteudo(id)]);
  if (!doc || !conteudo) {
    mostrarToast("Documento não encontrado", "erro");
    return;
  }
  const base = nomeSemExtensao(doc.nome) || "Documento";
  const tipo = tipoDeConteudo(doc, conteudo);
  const editado = Boolean(conteudo.html != null || (conteudo.planilha && conteudo.blob));
  const itens = [];

  if (tipo === "texto") {
    const html = () => htmlDoDocumento(doc, conteudo);
    itens.push(
      { icone: "file-type", rotulo: "PDF", acao: gerarEEntregar("Gerando o PDF...", `${base}.pdf`, async () => gerarPdfDeHtml(await html()), acao) },
      {
        icone: "file-text", rotulo: "Word (.docx)",
        acao: gerarEEntregar("Gerando o Word...", `${base}.docx`, async () => {
          const { htmlParaDocx } = await import("./html-para-docx.js");
          return htmlParaDocx(await html(), { titulo: base });
        }, acao)
      },
      {
        icone: "code", rotulo: "Página web (.html)",
        acao: gerarEEntregar("Gerando o HTML...", `${base}.html`,
          async () => new Blob([documentoHtmlCompleto(base, await html())], { type: "text/html;charset=utf-8" }), acao)
      },
      {
        icone: "hash", rotulo: "Markdown (.md)",
        acao: gerarEEntregar("Gerando o Markdown...", `${base}.md`,
          async () => new Blob([await htmlParaMarkdown(await html())], { type: "text/markdown;charset=utf-8" }), acao)
      },
      {
        icone: "align-left", rotulo: "Texto simples (.txt)",
        acao: gerarEEntregar("Gerando o texto...", `${base}.txt`,
          async () => new Blob(["﻿", htmlParaTexto(await html())], { type: "text/plain;charset=utf-8" }), acao)
      }
    );
  } else if (tipo === "planilha") {
    const dados = () => planilhaDoDocumento(conteudo, doc);
    itens.push(
      {
        icone: "file-spreadsheet", rotulo: "Excel (.xlsx), todas as abas",
        acao: gerarEEntregar("Gerando o Excel...", `${base}.xlsx`, async () => {
          const { gerarXlsx } = await import("../editors/planilha-dados.js");
          return gerarXlsx(await dados());
        }, acao)
      },
      {
        icone: "table-2", rotulo: aba ? `CSV (aba "${aba}")` : "CSV (primeira aba)",
        acao: gerarEEntregar("Gerando o CSV...", `${base}${aba ? ` - ${aba}` : ""}.csv`, async () => {
          const { gerarCsv } = await import("../editors/planilha-dados.js");
          return gerarCsv(await dados(), aba);
        }, acao)
      },
      {
        icone: "file-type", rotulo: "PDF (tabela, folha deitada)",
        acao: gerarEEntregar("Gerando o PDF...", `${base}.pdf`, async () => {
          const { htmlDaPlanilha } = await import("../editors/planilha-dados.js");
          return gerarPdfDeHtml(htmlDaPlanilha(await dados(), { limite: 5000, envolver: false }), { papel: "paisagem" });
        }, acao)
      }
    );
  }

  if (conteudo.blob) {
    const original = () => entregarArquivo(conteudo.blob, doc.nome, { acao, titulo: "Compartilhar documento" });
    if (tipo === "outro") {
      // PDF, EPUB e imagem: o arquivo é o próprio documento
      await original();
      return;
    }
    itens.push({
      icone: "file-down",
      rotulo: editado ? `Arquivo original (.${doc.ext}), sem as edições` : `Arquivo original (.${doc.ext})`,
      acao: original
    });
  }
  if (!itens.length) {
    mostrarToast("Esse documento está vazio", "aviso");
    return;
  }
  const titulos = { salvar: "Salvar no aparelho como...", compartilhar: "Compartilhar como..." };
  menuAcoes({ titulo: titulos[acao] || "Exportar como...", itens });
}
