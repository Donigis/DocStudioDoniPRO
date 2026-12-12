// Converte cada formato "de texto" em HTML limpo para o leitor de fluxo.
// Tudo passa pelo DOMPurify: arquivos de fora podem trazer <script>, onclick, iframes etc.
import DOMPurify from "dompurify";
import { escapeHtml } from "../core/util.js";

const LIMITE_LINHAS_PLANILHA = 3000;

function limpar(html) {
  return DOMPurify.sanitize(html, {
    FORBID_TAGS: ["style", "form", "input", "button", "textarea", "select", "iframe", "object", "embed"],
    FORBID_ATTR: ["style"],
    ADD_ATTR: ["colspan", "rowspan"]
  });
}

// Do "style" de um documento feito no editor só ficam alinhamento e cores (o resto quebraria os temas de leitura)
const ESTILOS_PERMITIDOS = ["text-align", "color", "background-color"];

/**
 * HTML do editor (fase 5) para o leitor: mantém alinhamento, cor e marca-texto; a lista de tarefas vira ☑/☐;
 * o <mark> do marca-texto vira <span> (a busca do leitor usa <mark> e não procura dentro de outro <mark>).
 */
export function limparEditado(html) {
  const seguro = DOMPurify.sanitize(html, {
    FORBID_TAGS: ["style", "form", "button", "textarea", "select", "iframe", "object", "embed"],
    ADD_ATTR: ["colspan", "rowspan", "data-checked", "data-type"]
  });
  const modelo = document.createElement("template");
  modelo.innerHTML = seguro;
  const raiz = modelo.content;
  raiz.querySelectorAll("[style]").forEach((el) => {
    const novos = ESTILOS_PERMITIDOS
      .map((prop) => [prop, el.style.getPropertyValue(prop)])
      .filter(([, valor]) => valor && !/url\(|expression/i.test(valor));
    if (novos.length) el.setAttribute("style", novos.map(([p, v]) => `${p}: ${v}`).join("; "));
    else el.removeAttribute("style");
  });
  raiz.querySelectorAll("li[data-checked]").forEach((li) => {
    const marcado = li.getAttribute("data-checked") === "true";
    li.querySelectorAll("label, input").forEach((el) => el.remove());
    const alvo = li.querySelector("p") || li;
    alvo.insertBefore(document.createTextNode(marcado ? "☑ " : "☐ "), alvo.firstChild);
    li.classList.add("tarefa");
  });
  raiz.querySelectorAll("input").forEach((el) => el.remove());
  raiz.querySelectorAll("mark").forEach((mark) => {
    const span = document.createElement("span");
    span.className = "marca-texto";
    for (const attr of Array.from(mark.attributes)) span.setAttribute(attr.name, attr.value);
    if (!span.style.backgroundColor) span.style.backgroundColor = "#fde047";
    span.append(...mark.childNodes);
    mark.replaceWith(span);
  });
  return modelo.innerHTML;
}

/**
 * Lê texto tentando UTF-8; se tiver bytes inválidos, usa Windows-1252
 * (muitos .txt antigos feitos no Windows em português vêm assim).
 */
export async function lerTexto(blob) {
  const buffer = await blob.arrayBuffer();
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(buffer).replace(/^﻿/, "");
  } catch {
    return new TextDecoder("windows-1252").decode(buffer);
  }
}

/** TXT: parágrafos separados por linha em branco; se o arquivo não usa linha em branco, cada linha é um parágrafo. */
export function textoParaHtml(texto) {
  const normal = texto.replace(/\r\n?/g, "\n");
  const linhas = normal.split("\n");
  const blocos = normal.split(/\n\s*\n/);
  const usarLinhas = blocos.length < Math.max(2, linhas.length / 12);
  const partes = usarLinhas ? linhas : blocos;
  return partes
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => `<p>${escapeHtml(p).replace(/\n/g, "<br>")}</p>`)
    .join("\n");
}

async function markdownParaHtml(texto) {
  const { marked } = await import("marked");
  const html = await marked.parse(texto, { gfm: true, breaks: false });
  return limpar(html);
}

function htmlDeArquivoParaHtml(texto) {
  const doc = new DOMParser().parseFromString(texto, "text/html");
  return limpar(doc.body ? doc.body.innerHTML : escapeHtml(texto));
}

/** RTF simples: tira os comandos, mantém parágrafos, acentos (\'e9) e Unicode (\u233?). */
export function rtfParaHtml(rtf) {
  const cp1252 = new TextDecoder("windows-1252");
  let texto = rtf
    // grupos que não são texto (fontes, cores, estilos, imagens, informações)
    .replace(/\{\\(?:fonttbl|colortbl|stylesheet|info|\*\\[a-z]+|pict)[^{}]*(?:\{[^{}]*\}[^{}]*)*\}/gi, "")
    .replace(/\\par[d]?\b ?/g, "\n")
    .replace(/\\line\b ?/g, "\n")
    .replace(/\\tab\b ?/g, "\t")
    .replace(/\\u(-?\d+)\??/g, (_, n) => String.fromCharCode(Number(n) < 0 ? Number(n) + 65536 : Number(n)))
    .replace(/\\'([0-9a-fA-F]{2})/g, (_, h) => cp1252.decode(new Uint8Array([parseInt(h, 16)])))
    .replace(/\\[a-zA-Z]+-?\d* ?/g, "")
    .replace(/\\([{}\\])/g, "$1")
    .replace(/[{}]/g, "");
  texto = texto.replace(/\n{3,}/g, "\n\n").trim();
  return texto
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => `<p>${escapeHtml(l)}</p>`)
    .join("\n");
}

async function codigoParaHtml(texto, linguagem, ext) {
  let fonte = texto;
  if (ext === "json") {
    try {
      fonte = JSON.stringify(JSON.parse(texto), null, 2);
    } catch {
      // JSON inválido: mostra como veio
    }
  }
  const { default: hljs } = await import("highlight.js/lib/common");
  let corpo;
  try {
    corpo = linguagem && hljs.getLanguage(linguagem)
      ? hljs.highlight(fonte, { language: linguagem, ignoreIllegals: true }).value
      : hljs.highlightAuto(fonte.slice(0, 200000)).value;
  } catch {
    corpo = escapeHtml(fonte);
  }
  return `<pre><code class="hljs">${corpo}</code></pre>`;
}

async function docxParaHtml(blob) {
  const { default: mammoth } = await import("mammoth/mammoth.browser.js");
  const resultado = await mammoth.convertToHtml({ arrayBuffer: await blob.arrayBuffer() });
  return limpar(resultado.value || "<p></p>");
}

async function abrirZip(blob) {
  const { default: JSZip } = await import("jszip");
  return JSZip.loadAsync(await blob.arrayBuffer());
}

/** ODT: títulos (com nível), parágrafos, listas e tabelas simples. */
async function odtParaHtml(blob) {
  const zip = await abrirZip(blob);
  const arquivo = zip.file("content.xml");
  if (!arquivo) throw new Error("ODT sem content.xml");
  const xml = new DOMParser().parseFromString(await arquivo.async("string"), "application/xml");
  const corpo = xml.getElementsByTagName("office:text")[0] || xml.documentElement;

  function converter(no) {
    let html = "";
    for (const filho of Array.from(no.childNodes)) {
      if (filho.nodeType !== 1) continue;
      const nome = filho.nodeName;
      if (nome === "text:h") {
        const nivel = Math.min(6, Math.max(1, Number(filho.getAttribute("text:outline-level")) || 2));
        const t = filho.textContent.trim();
        if (t) html += `<h${nivel}>${escapeHtml(t)}</h${nivel}>`;
      } else if (nome === "text:p") {
        const t = filho.textContent.trim();
        html += t ? `<p>${escapeHtml(t)}</p>` : "";
      } else if (nome === "text:list") {
        html += "<ul>";
        for (const item of Array.from(filho.childNodes)) {
          if (item.nodeName === "text:list-item") html += `<li>${escapeHtml(item.textContent.trim())}</li>`;
        }
        html += "</ul>";
      } else if (nome === "table:table") {
        html += '<div class="tabela-rolavel"><table>';
        for (const linha of Array.from(filho.getElementsByTagName("table:table-row"))) {
          html += "<tr>";
          for (const celula of Array.from(linha.getElementsByTagName("table:table-cell"))) {
            html += `<td>${escapeHtml(celula.textContent.trim())}</td>`;
          }
          html += "</tr>";
        }
        html += "</table></div>";
      } else if (nome === "text:section" || nome === "text:soft-page-break") {
        html += converter(filho);
      }
    }
    return html;
  }
  return converter(corpo) || "<p></p>";
}

/** PPTX: o texto de cada slide, na ordem. */
async function pptxParaHtml(blob) {
  const zip = await abrirZip(blob);
  const slides = Object.keys(zip.files)
    .filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n))
    .sort((a, b) => Number(a.match(/slide(\d+)/)[1]) - Number(b.match(/slide(\d+)/)[1]));
  if (!slides.length) return "<p>Nenhum slide encontrado.</p>";
  const parser = new DOMParser();
  let html = "";
  for (let i = 0; i < slides.length; i++) {
    const xml = parser.parseFromString(await zip.file(slides[i]).async("string"), "application/xml");
    const paragrafos = Array.from(xml.getElementsByTagName("a:p"))
      .map((p) => Array.from(p.getElementsByTagName("a:t")).map((t) => t.textContent).join("").trim())
      .filter(Boolean);
    html += `<h2>Slide ${i + 1}${paragrafos[0] ? ": " + escapeHtml(paragrafos[0]) : ""}</h2>`;
    html += paragrafos.slice(1).map((p) => `<p>${escapeHtml(p)}</p>`).join("");
    if (i < slides.length - 1) html += "<hr>";
  }
  return html;
}

/** Planilha só para leitura: uma tabela por aba, com o nome da aba como título (vira o sumário). */
export async function lerLivroPlanilha(blob, ext) {
  const XLSX = await import("xlsx");
  // CSV: decodifica o texto antes (acentos de arquivos feitos no Excel em português vêm em Windows-1252)
  if (ext === "csv") return { XLSX, livro: XLSX.read(await lerTexto(blob), { type: "string", cellDates: true }) };
  return { XLSX, livro: XLSX.read(await blob.arrayBuffer(), { type: "array", cellDates: true, cellNF: true }) };
}

async function planilhaParaHtml(blob, ext) {
  const { XLSX, livro } = await lerLivroPlanilha(blob, ext);
  let html = "";
  for (const nome of livro.SheetNames) {
    const linhas = XLSX.utils.sheet_to_json(livro.Sheets[nome], { header: 1, defval: "", raw: false });
    html += `<h2>${escapeHtml(nome)}</h2>`;
    if (!linhas.length) {
      html += '<p class="aviso-leitor">Aba vazia.</p>';
      continue;
    }
    const mostrar = linhas.slice(0, LIMITE_LINHAS_PLANILHA);
    const colunas = Math.max(...mostrar.map((l) => l.length));
    html += '<div class="tabela-rolavel"><table>';
    mostrar.forEach((linha, i) => {
      const tag = i === 0 ? "th" : "td";
      html += "<tr>";
      for (let c = 0; c < colunas; c++) html += `<${tag}>${escapeHtml(linha[c] ?? "")}</${tag}>`;
      html += "</tr>";
    });
    html += "</table></div>";
    if (linhas.length > LIMITE_LINHAS_PLANILHA) {
      html += `<p class="aviso-leitor">Mostrando ${LIMITE_LINHAS_PLANILHA} de ${linhas.length} linhas.
        A planilha inteira abre no editor de planilhas.</p>`;
    }
  }
  return html || "<p></p>";
}

/**
 * @param {object} doc       registro da biblioteca
 * @param {object} conteudo  { blob, html, planilha }
 * @returns {Promise<{ html: string, classe?: string, permitePaginado: boolean }>}
 */
export async function converterParaHtml(doc, conteudo) {
  // Conteúdo criado/editado no app tem prioridade sobre o arquivo original
  if (conteudo && conteudo.html != null) {
    return { html: limparEditado(conteudo.html), permitePaginado: true };
  }
  if (conteudo && conteudo.planilha) {
    // Planilha criada ou editada no app: valores calculados (as fórmulas aparecem com o resultado)
    const { htmlDaPlanilha } = await import("../editors/planilha-dados.js");
    return { html: htmlDaPlanilha(conteudo.planilha, { limite: LIMITE_LINHAS_PLANILHA }), permitePaginado: false };
  }
  const blob = conteudo && conteudo.blob;
  if (!blob) return { html: '<p class="aviso-leitor">Documento vazio.</p>', permitePaginado: false };

  switch (doc.tipo) {
    case "markdown":
      return { html: await markdownParaHtml(await lerTexto(blob)), permitePaginado: true };
    case "html":
      return { html: htmlDeArquivoParaHtml(await lerTexto(blob)), permitePaginado: true };
    case "rtf":
      return { html: rtfParaHtml(await lerTexto(blob)), permitePaginado: true };
    case "codigo":
      return {
        html: await codigoParaHtml(await lerTexto(blob), doc.linguagem, doc.ext),
        classe: "modo-codigo",
        permitePaginado: false
      };
    case "docx":
      try {
        return { html: await docxParaHtml(blob), permitePaginado: true };
      } catch (erro) {
        if (doc.ext === "doc") {
          return {
            html: '<p class="aviso-leitor">Este é um .doc antigo (Word 97–2003), que não dá para ler sem internet. ' +
              "Abra no Word ou no Google Docs e salve como .docx.</p>",
            permitePaginado: false
          };
        }
        throw erro;
      }
    case "odt":
      return { html: await odtParaHtml(blob), permitePaginado: true };
    case "pptx":
      return { html: await pptxParaHtml(blob), permitePaginado: true };
    case "planilha":
      return { html: await planilhaParaHtml(blob, doc.ext), permitePaginado: false };
    default:
      return { html: textoParaHtml(await lerTexto(blob)), permitePaginado: true };
  }
}
