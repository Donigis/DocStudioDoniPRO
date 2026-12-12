// Descobre o formato do arquivo (pela extensão, pelo MIME ou pelos primeiros bytes)
// e diz qual leitor/editor abre cada um.
import { extensaoDe } from "./util.js";

// tipo   = qual leitor abre (fase 3) ou editor (fase 5)
// grupo  = "texto" | "planilha" | "pdf" | "epub" | "imagem" (decide ícone, cor e filtros da biblioteca)
export const FORMATOS = {
  txt: { tipo: "texto", grupo: "texto", rotulo: "TXT", mime: "text/plain" },
  log: { tipo: "texto", grupo: "texto", rotulo: "LOG", mime: "text/plain" },
  ini: { tipo: "texto", grupo: "texto", rotulo: "INI", mime: "text/plain" },
  md: { tipo: "markdown", grupo: "texto", rotulo: "MD", mime: "text/markdown" },
  markdown: { tipo: "markdown", grupo: "texto", rotulo: "MD", mime: "text/markdown" },
  html: { tipo: "html", grupo: "texto", rotulo: "HTML", mime: "text/html" },
  htm: { tipo: "html", grupo: "texto", rotulo: "HTML", mime: "text/html" },
  rtf: { tipo: "rtf", grupo: "texto", rotulo: "RTF", mime: "application/rtf" },
  docx: {
    tipo: "docx", grupo: "texto", rotulo: "DOCX",
    mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
  },
  doc: { tipo: "docx", grupo: "texto", rotulo: "DOC", mime: "application/msword" },
  odt: { tipo: "odt", grupo: "texto", rotulo: "ODT", mime: "application/vnd.oasis.opendocument.text" },
  pptx: {
    tipo: "pptx", grupo: "texto", rotulo: "PPTX",
    mime: "application/vnd.openxmlformats-officedocument.presentationml.presentation"
  },
  pdf: { tipo: "pdf", grupo: "pdf", rotulo: "PDF", mime: "application/pdf" },
  epub: { tipo: "epub", grupo: "epub", rotulo: "EPUB", mime: "application/epub+zip" },
  xlsx: {
    tipo: "planilha", grupo: "planilha", rotulo: "XLSX",
    mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
  },
  xls: { tipo: "planilha", grupo: "planilha", rotulo: "XLS", mime: "application/vnd.ms-excel" },
  ods: { tipo: "planilha", grupo: "planilha", rotulo: "ODS", mime: "application/vnd.oasis.opendocument.spreadsheet" },
  csv: { tipo: "planilha", grupo: "planilha", rotulo: "CSV", mime: "text/csv" },
  png: { tipo: "imagem", grupo: "imagem", rotulo: "PNG", mime: "image/png" },
  jpg: { tipo: "imagem", grupo: "imagem", rotulo: "JPG", mime: "image/jpeg" },
  jpeg: { tipo: "imagem", grupo: "imagem", rotulo: "JPG", mime: "image/jpeg" },
  webp: { tipo: "imagem", grupo: "imagem", rotulo: "WEBP", mime: "image/webp" },
  gif: { tipo: "imagem", grupo: "imagem", rotulo: "GIF", mime: "image/gif" },
  bmp: { tipo: "imagem", grupo: "imagem", rotulo: "BMP", mime: "image/bmp" },
  svg: { tipo: "imagem", grupo: "imagem", rotulo: "SVG", mime: "image/svg+xml" }
};

// Código-fonte: abre no leitor de texto com cores (highlight.js) — a chave é a linguagem do highlight.js
export const LINGUAGENS_CODIGO = {
  js: "javascript", mjs: "javascript", cjs: "javascript", ts: "typescript", jsx: "javascript", tsx: "typescript",
  json: "json", xml: "xml", css: "css", scss: "scss", py: "python", java: "java", kt: "kotlin", c: "c",
  h: "c", cpp: "cpp", hpp: "cpp", cs: "csharp", php: "php", rb: "ruby", go: "go", rs: "rust", swift: "swift",
  sql: "sql", sh: "bash", bat: "dos", ps1: "powershell", yml: "yaml", yaml: "yaml", toml: "ini", lua: "lua",
  dart: "dart", vue: "xml", gradle: "gradle"
};

const MIME_PARA_EXT = {};
for (const [ext, f] of Object.entries(FORMATOS)) {
  if (!MIME_PARA_EXT[f.mime]) MIME_PARA_EXT[f.mime] = ext;
}
MIME_PARA_EXT["text/x-markdown"] = "md";
MIME_PARA_EXT["text/comma-separated-values"] = "csv";
MIME_PARA_EXT["text/rtf"] = "rtf";
MIME_PARA_EXT["application/json"] = "json";

export const ESTILO_GRUPO = {
  texto: { icone: "file-text", classe: "bg-blue-100 text-blue-600 dark:bg-blue-950 dark:text-blue-400" },
  planilha: { icone: "table-2", classe: "bg-emerald-100 text-emerald-600 dark:bg-emerald-950 dark:text-emerald-400" },
  pdf: { icone: "file-type", classe: "bg-rose-100 text-rose-600 dark:bg-rose-950 dark:text-rose-400" },
  epub: { icone: "book-open", classe: "bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-400" },
  imagem: { icone: "file-image", classe: "bg-violet-100 text-violet-600 dark:bg-violet-950 dark:text-violet-400" },
  codigo: { icone: "code", classe: "bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300" }
};

/** Formato a partir da extensão. Extensão desconhecida = texto simples. */
export function formatoPorExtensao(ext) {
  const e = String(ext || "").toLowerCase();
  if (FORMATOS[e]) return { ext: e, ...FORMATOS[e] };
  if (LINGUAGENS_CODIGO[e]) {
    return { ext: e, tipo: "codigo", grupo: "codigo", rotulo: e.toUpperCase(), mime: "text/plain",
      linguagem: LINGUAGENS_CODIGO[e] };
  }
  return { ext: e || "txt", tipo: "texto", grupo: "texto", rotulo: (e || "txt").toUpperCase(), mime: "text/plain" };
}

export function extensaoPorMime(mime) {
  return MIME_PARA_EXT[String(mime || "").split(";")[0].trim().toLowerCase()] || "";
}

function bytesComecamCom(bytes, assinatura) {
  return assinatura.every((b, i) => bytes[i] === b);
}

function contemTexto(bytes, texto) {
  const alvo = new TextEncoder().encode(texto);
  outer: for (let i = 0; i <= bytes.length - alvo.length; i++) {
    for (let j = 0; j < alvo.length; j++) if (bytes[i + j] !== alvo[j]) continue outer;
    return true;
  }
  return false;
}

/**
 * Olha os primeiros bytes (até 64 KB) para descobrir o formato quando o arquivo chega sem extensão
 * (comum no "Abrir com..." do Android, que manda content://.../12345).
 * @param {Blob} blob
 * @returns {Promise<string>} extensão provável ("" se não souber)
 */
export async function farejarExtensao(blob) {
  const bytes = new Uint8Array(await blob.slice(0, 65536).arrayBuffer());
  if (bytesComecamCom(bytes, [0x25, 0x50, 0x44, 0x46])) return "pdf"; // %PDF
  if (bytesComecamCom(bytes, [0x89, 0x50, 0x4e, 0x47])) return "png";
  if (bytesComecamCom(bytes, [0xff, 0xd8, 0xff])) return "jpg";
  if (bytesComecamCom(bytes, [0x47, 0x49, 0x46, 0x38])) return "gif";
  if (bytesComecamCom(bytes, [0x42, 0x4d])) return "bmp";
  if (bytesComecamCom(bytes, [0x52, 0x49, 0x46, 0x46]) && contemTexto(bytes.slice(8, 12), "WEBP")) return "webp";
  if (bytesComecamCom(bytes, [0xd0, 0xcf, 0x11, 0xe0])) return "xls"; // OLE antigo (xls/doc): tenta planilha
  if (bytesComecamCom(bytes, [0x7b, 0x5c, 0x72, 0x74, 0x66])) return "rtf"; // {\rtf
  if (bytesComecamCom(bytes, [0x50, 0x4b, 0x03, 0x04])) {
    // ZIP: o conteúdo diz o que é
    if (contemTexto(bytes, "application/epub+zip")) return "epub";
    if (contemTexto(bytes, "application/vnd.oasis.opendocument.text")) return "odt";
    if (contemTexto(bytes, "application/vnd.oasis.opendocument.spreadsheet")) return "ods";
    if (contemTexto(bytes, "word/")) return "docx";
    if (contemTexto(bytes, "xl/")) return "xlsx";
    if (contemTexto(bytes, "ppt/")) return "pptx";
    return "";
  }
  const inicio = new TextDecoder("utf-8", { fatal: false }).decode(bytes.slice(0, 2048)).trimStart().toLowerCase();
  if (inicio.startsWith("<!doctype html") || inicio.startsWith("<html")) return "html";
  if (inicio.startsWith("<svg") || (inicio.startsWith("<?xml") && inicio.includes("<svg"))) return "svg";
  if (inicio.startsWith("{") || inicio.startsWith("[")) return "json";
  return "txt";
}

/**
 * Decide nome + formato final de um arquivo recebido.
 * @param {Blob} blob
 * @param {string} nome  nome original (pode vir sem extensão)
 * @param {string} [mime]
 */
export async function identificarArquivo(blob, nome, mime) {
  let ext = extensaoDe(nome);
  if (!ext || (!FORMATOS[ext] && !LINGUAGENS_CODIGO[ext])) {
    const porMime = extensaoPorMime(mime || blob.type);
    const porBytes = porMime ? "" : await farejarExtensao(blob);
    const descoberta = porMime || porBytes;
    if (descoberta && !ext) {
      nome = `${nome || "Documento"}.${descoberta}`;
      ext = descoberta;
    } else if (descoberta && !FORMATOS[ext] && !LINGUAGENS_CODIGO[ext]) {
      ext = descoberta;
    }
  }
  return { nome: nome || "Documento.txt", formato: formatoPorExtensao(ext) };
}

/** Lista de extensões para o atributo accept do seletor de arquivos. */
export function aceitarNoSeletor() {
  const todas = [...Object.keys(FORMATOS), ...Object.keys(LINGUAGENS_CODIGO)];
  return todas.map((e) => "." + e).join(",");
}
