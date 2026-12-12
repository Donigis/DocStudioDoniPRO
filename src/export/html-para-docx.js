// Converte o HTML do documento num .docx de verdade (abre no Word, Google Docs, WPS, LibreOffice):
// títulos, parágrafos, negrito/itálico/sublinhado/tachado, cor, marca-texto, links, listas (com níveis),
// citação, código, linha divisória, tabelas (com células juntadas) e imagens embutidas.
import {
  Document, Packer, Paragraph, TextRun, HeadingLevel, AlignmentType, Table, TableRow, TableCell, WidthType,
  ImageRun, ExternalHyperlink, BorderStyle, LevelFormat, ShadingType
} from "docx";

const TITULOS = {
  H1: HeadingLevel.HEADING_1, H2: HeadingLevel.HEADING_2, H3: HeadingLevel.HEADING_3,
  H4: HeadingLevel.HEADING_4, H5: HeadingLevel.HEADING_5, H6: HeadingLevel.HEADING_6
};
const ALINHAMENTOS = {
  left: AlignmentType.LEFT, start: AlignmentType.LEFT, center: AlignmentType.CENTER,
  right: AlignmentType.RIGHT, end: AlignmentType.RIGHT, justify: AlignmentType.JUSTIFIED
};
const BLOCOS = new Set(["P", "DIV", "H1", "H2", "H3", "H4", "H5", "H6", "UL", "OL", "LI", "BLOCKQUOTE", "PRE",
  "TABLE", "HR", "FIGURE", "SECTION", "ARTICLE", "MAIN", "HEADER", "FOOTER", "ASIDE", "NAV", "DL", "DT", "DD",
  "FIGCAPTION", "THEAD", "TBODY", "TR"]);
const LARGURA_MAX_IMAGEM = 600; // px (≈ 16 cm, a largura útil da página A4)
const FONTE_CODIGO = "Consolas";

/** "rgb(220, 38, 38)" ou "#dc2626" → "DC2626" */
function corHex(valor) {
  if (!valor) return undefined;
  const v = valor.trim().toLowerCase();
  let m = /^#([0-9a-f]{6})$/.exec(v);
  if (m) return m[1].toUpperCase();
  m = /^#([0-9a-f]{3})$/.exec(v);
  if (m) return m[1].split("").map((c) => c + c).join("").toUpperCase();
  m = /^rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)(?:[,\s/]+([\d.]+))?\s*\)$/.exec(v);
  if (m) {
    if (m[4] !== undefined && Number(m[4]) === 0) return undefined; // transparente
    return [m[1], m[2], m[3]].map((n) => Number(n).toString(16).padStart(2, "0")).join("").toUpperCase();
  }
  return undefined;
}

function alinhamentoDe(el) {
  const a = el && el.style ? el.style.textAlign : "";
  return ALINHAMENTOS[a] || undefined;
}

function temBlocoDentro(el) {
  return Array.from(el.children).some((f) => BLOCOS.has(f.nodeName));
}

// ---------------------------------------------------------------------------------------------------------------
// IMAGENS
// ---------------------------------------------------------------------------------------------------------------

function carregarImagem(src) {
  return new Promise((resolver, rejeitar) => {
    const img = new window.Image();
    img.onload = () => resolver(img);
    img.onerror = () => rejeitar(new Error("imagem"));
    img.src = src;
  });
}

function dataUrlParaBytes(dataUrl) {
  const base64 = dataUrl.slice(dataUrl.indexOf(",") + 1);
  const binario = atob(base64);
  const bytes = new Uint8Array(binario.length);
  for (let i = 0; i < binario.length; i++) bytes[i] = binario.charCodeAt(i);
  return bytes;
}

/** Imagem embutida (data:). WEBP/SVG viram PNG (o Word não abre esses). Imagem da internet é ignorada (offline). */
async function imagemParaRun(img) {
  const src = img.getAttribute("src") || "";
  if (!src.startsWith("data:image/") && !src.startsWith("blob:")) return null;
  try {
    const carregada = await carregarImagem(src);
    const w = carregada.naturalWidth || 300;
    const h = carregada.naturalHeight || 200;
    const escala = Math.min(1, LARGURA_MAX_IMAGEM / w);
    const mime = /^data:image\/([a-z+]+)/.exec(src);
    let tipo = mime ? mime[1].replace("jpeg", "jpg") : "";
    let bytes;
    if (["png", "jpg", "gif", "bmp"].includes(tipo) && src.startsWith("data:")) {
      bytes = dataUrlParaBytes(src);
    } else {
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      canvas.getContext("2d").drawImage(carregada, 0, 0);
      bytes = dataUrlParaBytes(canvas.toDataURL("image/png"));
      tipo = "png";
    }
    return new ImageRun({
      type: tipo,
      data: bytes,
      transformation: { width: Math.round(w * escala), height: Math.round(h * escala) },
      altText: { name: img.getAttribute("alt") || "imagem", description: img.getAttribute("alt") || "", title: "" }
    });
  } catch (erro) {
    console.warn("Imagem ignorada no DOCX:", erro);
    return null;
  }
}

// ---------------------------------------------------------------------------------------------------------------
// TEXTO (negrito, itálico, cor, links...)
// ---------------------------------------------------------------------------------------------------------------

function estiloDoElemento(el, herdado) {
  const e = { ...herdado };
  const tag = el.nodeName;
  if (tag === "B" || tag === "STRONG" || tag === "TH") e.negrito = true;
  if (tag === "I" || tag === "EM" || tag === "CITE") e.italico = true;
  if (tag === "U" || tag === "INS") e.sublinhado = true;
  if (tag === "S" || tag === "DEL" || tag === "STRIKE") e.tachado = true;
  if (tag === "CODE" || tag === "KBD" || tag === "SAMP") e.codigo = true;
  if (tag === "SUP") e.sobrescrito = true;
  if (tag === "SUB") e.subscrito = true;
  if (tag === "MARK" || (el.classList && el.classList.contains("marca-texto"))) {
    e.fundo = corHex(el.style && el.style.backgroundColor) || "FDE047";
  } else if (el.style && el.style.backgroundColor) {
    const fundo = corHex(el.style.backgroundColor);
    if (fundo) e.fundo = fundo;
  }
  if (el.style && el.style.color) {
    const cor = corHex(el.style.color);
    if (cor) e.cor = cor;
  }
  if (el.style && el.style.fontWeight && Number(el.style.fontWeight) >= 600) e.negrito = true;
  if (el.style && el.style.fontStyle === "italic") e.italico = true;
  return e;
}

function criarRun(texto, e) {
  return new TextRun({
    text: texto,
    bold: e.negrito || undefined,
    italics: e.italico || undefined,
    underline: e.sublinhado || e.link ? {} : undefined,
    strike: e.tachado || undefined,
    color: e.link ? "1D4ED8" : e.cor,
    shading: e.fundo ? { type: ShadingType.CLEAR, color: "auto", fill: e.fundo } : undefined,
    font: e.codigo ? FONTE_CODIGO : undefined,
    size: e.codigo ? 20 : undefined,
    superScript: e.sobrescrito || undefined,
    subScript: e.subscrito || undefined
  });
}

/** Texto de dentro de um parágrafo → TextRun / link / imagem. */
async function corridas(no, e, saida = []) {
  for (const filho of Array.from(no.childNodes)) {
    if (filho.nodeType === 3) {
      const texto = e.preformatado ? filho.nodeValue : filho.nodeValue.replace(/\s+/g, " ");
      if (texto) saida.push(criarRun(texto, e));
      continue;
    }
    if (filho.nodeType !== 1) continue;
    const tag = filho.nodeName;
    if (tag === "BR") {
      saida.push(new TextRun({ text: "", break: 1 }));
    } else if (tag === "IMG") {
      const run = await imagemParaRun(filho);
      if (run) saida.push(run);
    } else if (tag === "A" && filho.getAttribute("href") && !e.link) {
      const href = filho.getAttribute("href");
      const dentro = await corridas(filho, { ...estiloDoElemento(filho, e), link: true }, []);
      if (/^(https?:|mailto:|tel:)/i.test(href) && dentro.length) {
        saida.push(new ExternalHyperlink({ link: href, children: dentro }));
      } else {
        saida.push(...dentro);
      }
    } else if (tag === "INPUT" || tag === "SCRIPT" || tag === "STYLE") {
      // nada
    } else {
      await corridas(filho, estiloDoElemento(filho, e), saida);
    }
  }
  return saida;
}

// ---------------------------------------------------------------------------------------------------------------
// BLOCOS (parágrafos, títulos, listas, tabelas...)
// ---------------------------------------------------------------------------------------------------------------

function opcoesParagrafo(ctx, extra = {}) {
  const o = { ...extra };
  if (ctx.citacao) {
    o.indent = { left: 567 * ctx.citacao };
    o.border = { left: { style: BorderStyle.SINGLE, size: 18, color: "2563EB", space: 8 } };
  }
  return o;
}

async function paragrafo(el, ctx, extra = {}) {
  const e = estiloDoElemento(el, ctx.estilo || {});
  const filhos = await corridas(el, e);
  return new Paragraph({
    ...opcoesParagrafo(ctx, extra),
    alignment: alinhamentoDe(el) || extra.alignment,
    children: filhos.length ? filhos : [new TextRun("")]
  });
}

async function lista(el, ctx, nivel, saida) {
  const ordenada = el.nodeName === "OL";
  const instancia = ordenada ? ++ctx.contadorListas : 0;
  for (const li of Array.from(el.children)) {
    if (li.nodeName !== "LI") continue;
    const marcador = ordenada
      ? { numbering: { reference: "lista-numerada", level: Math.min(nivel, 8), instance: instancia } }
      : { bullet: { level: Math.min(nivel, 8) } };
    let primeiro = true;
    const inline = [];
    const despejarInline = async () => {
      if (!inline.length) return;
      const tmp = document.createElement("p");
      inline.splice(0).forEach((n) => tmp.appendChild(n.cloneNode(true)));
      if (tmp.textContent.trim() || tmp.querySelector("img")) {
        saida.push(await paragrafo(tmp, ctx, primeiro ? marcador : { indent: { left: 720 * (nivel + 1) } }));
        primeiro = false;
      }
    };
    const percorrer = async (nos) => {
      for (const filho of nos) {
        const tag = filho.nodeType === 1 ? filho.nodeName : "";
        if (tag === "UL" || tag === "OL") {
          await despejarInline();
          await lista(filho, ctx, nivel + 1, saida);
        } else if (tag === "P" || (tag === "DIV" && !temBlocoDentro(filho))) {
          await despejarInline();
          saida.push(await paragrafo(filho, ctx, primeiro ? marcador : { indent: { left: 720 * (nivel + 1) } }));
          primeiro = false;
        } else if (tag === "DIV") {
          await percorrer(Array.from(filho.childNodes)); // embrulho (ex.: item de tarefa, tabela rolável)
        } else if (tag === "LABEL") {
          // caixinha da lista de tarefas sem texto: ignora
        } else if (tag && BLOCOS.has(tag)) {
          // tabela, citação, código ou título dentro do item: vira bloco normal logo abaixo
          await despejarInline();
          if (primeiro) {
            saida.push(new Paragraph({ ...marcador, children: [new TextRun("")] }));
            primeiro = false;
          }
          const caixa = document.createElement("div");
          caixa.appendChild(filho.cloneNode(true));
          saida.push(...(await blocos(caixa, ctx)));
        } else {
          inline.push(filho);
        }
      }
    };
    await percorrer(Array.from(li.childNodes));
    await despejarInline();
    if (primeiro) saida.push(new Paragraph({ ...marcador, children: [new TextRun("")] }));
  }
}

async function tabela(el, ctx) {
  const linhas = Array.from(el.querySelectorAll("tr")).filter((tr) => tr.closest("table") === el);
  if (!linhas.length) return null;
  const rows = [];
  for (const tr of linhas) {
    const cells = [];
    for (const celula of Array.from(tr.children)) {
      if (celula.nodeName !== "TD" && celula.nodeName !== "TH") continue;
      const cabecalho = celula.nodeName === "TH";
      const subCtx = { ...ctx, estilo: cabecalho ? { ...(ctx.estilo || {}), negrito: true } : ctx.estilo, citacao: 0 };
      let conteudo = [];
      if (temBlocoDentro(celula)) conteudo = await blocos(celula, subCtx);
      else conteudo = [await paragrafo(celula, subCtx, { alignment: celula.classList.contains("num") ? AlignmentType.RIGHT : undefined })];
      cells.push(new TableCell({
        children: conteudo.length ? conteudo : [new Paragraph("")],
        columnSpan: Number(celula.getAttribute("colspan")) > 1 ? Number(celula.getAttribute("colspan")) : undefined,
        rowSpan: Number(celula.getAttribute("rowspan")) > 1 ? Number(celula.getAttribute("rowspan")) : undefined,
        shading: cabecalho ? { type: ShadingType.CLEAR, color: "auto", fill: "F1F5F9" } : undefined,
        margins: { top: 60, bottom: 60, left: 100, right: 100 }
      }));
    }
    if (cells.length) {
      rows.push(new TableRow({
        children: cells,
        tableHeader: Array.from(tr.children).every((c) => c.nodeName === "TH") || undefined
      }));
    }
  }
  if (!rows.length) return null;
  return new Table({ rows, width: { size: 100, type: WidthType.PERCENTAGE } });
}

async function blocos(raiz, ctx) {
  const saida = [];
  const soltos = []; // texto/inline fora de parágrafo
  const despejar = async () => {
    if (!soltos.length) return;
    const tmp = document.createElement("p");
    soltos.splice(0).forEach((n) => tmp.appendChild(n.cloneNode(true)));
    if (tmp.textContent.trim() || tmp.querySelector("img")) saida.push(await paragrafo(tmp, ctx));
  };
  for (const filho of Array.from(raiz.childNodes)) {
    if (filho.nodeType === 3) {
      if (filho.nodeValue.trim()) soltos.push(filho);
      continue;
    }
    if (filho.nodeType !== 1) continue;
    const tag = filho.nodeName;
    if (!BLOCOS.has(tag) && tag !== "IMG") {
      soltos.push(filho);
      continue;
    }
    await despejar();
    if (TITULOS[tag]) {
      saida.push(await paragrafo(filho, { ...ctx, estilo: {} }, { heading: TITULOS[tag] }));
    } else if (tag === "P" || tag === "DT" || tag === "DD" || tag === "FIGCAPTION" ||
      (tag === "DIV" && !temBlocoDentro(filho))) {
      if (filho.textContent.trim() || filho.querySelector("img,br")) saida.push(await paragrafo(filho, ctx));
    } else if (tag === "UL" || tag === "OL") {
      await lista(filho, ctx, 0, saida);
    } else if (tag === "LI") {
      saida.push(await paragrafo(filho, ctx, { bullet: { level: 0 } }));
    } else if (tag === "BLOCKQUOTE") {
      saida.push(...(await blocos(filho, { ...ctx, citacao: (ctx.citacao || 0) + 1, estilo: { ...(ctx.estilo || {}), italico: true } })));
    } else if (tag === "PRE") {
      const linhasCodigo = filho.textContent.replace(/\n$/, "").split("\n");
      linhasCodigo.forEach((linha) => {
        saida.push(new Paragraph({
          ...opcoesParagrafo(ctx),
          shading: { type: ShadingType.CLEAR, color: "auto", fill: "F3F4F6" },
          spacing: { after: 0, line: 260 },
          children: [new TextRun({ text: linha || " ", font: FONTE_CODIGO, size: 19 })]
        }));
      });
      saida.push(new Paragraph({ children: [] }));
    } else if (tag === "HR") {
      saida.push(new Paragraph({
        border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: "999999", space: 1 } },
        children: []
      }));
    } else if (tag === "TABLE") {
      const t = await tabela(filho, ctx);
      if (t) {
        saida.push(t);
        saida.push(new Paragraph({ children: [] })); // espaço depois da tabela
      }
    } else if (tag === "IMG") {
      const run = await imagemParaRun(filho);
      if (run) saida.push(new Paragraph({ alignment: AlignmentType.CENTER, children: [run] }));
    } else if (tag === "TR" || tag === "THEAD" || tag === "TBODY") {
      // pedaço de tabela solto: trata como tabela
      const t = document.createElement("table");
      t.appendChild(filho.cloneNode(true));
      const tb = await tabela(t, ctx);
      if (tb) saida.push(tb);
    } else {
      saida.push(...(await blocos(filho, ctx)));
    }
  }
  await despejar();
  return saida;
}

/**
 * @param {string} html  corpo do documento
 * @param {{ titulo?: string }} opcoes
 * @returns {Promise<Blob>}
 */
export async function htmlParaDocx(html, { titulo = "Documento" } = {}) {
  const modelo = document.createElement("template");
  modelo.innerHTML = html;
  const ctx = { contadorListas: 0, citacao: 0, estilo: {} };
  const filhos = await blocos(modelo.content, ctx);
  const doc = new Document({
    creator: "DocStudio PRO",
    title: titulo,
    styles: {
      default: {
        document: { run: { font: "Calibri", size: 24 }, paragraph: { spacing: { after: 120, line: 300 } } }
      }
    },
    numbering: {
      config: [{
        reference: "lista-numerada",
        levels: Array.from({ length: 9 }, (_, nivel) => ({
          level: nivel,
          format: [LevelFormat.DECIMAL, LevelFormat.LOWER_LETTER, LevelFormat.LOWER_ROMAN][nivel % 3],
          text: `%${nivel + 1}.`,
          alignment: AlignmentType.START,
          style: { paragraph: { indent: { left: 720 * (nivel + 1), hanging: 360 } } }
        }))
      }]
    },
    sections: [{
      properties: { page: { margin: { top: 1134, bottom: 1134, left: 1134, right: 1134 } } }, // 2 cm
      children: filhos.length ? filhos : [new Paragraph("")]
    }]
  });
  return Packer.toBlob(doc);
}
