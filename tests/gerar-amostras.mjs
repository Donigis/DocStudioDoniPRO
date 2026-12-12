// Gera arquivos de exemplo em tests/amostras/ para testar todos os leitores sem precisar de arquivos reais.
// Uso: node tests/gerar-amostras.mjs
import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import JSZip from "jszip";
import * as XLSX from "xlsx";
import { Document, Packer, Paragraph, HeadingLevel, TextRun } from "docx";

const pasta = join(dirname(fileURLToPath(import.meta.url)), "amostras");
mkdirSync(pasta, { recursive: true });
const salvar = (nome, dados) => {
  writeFileSync(join(pasta, nome), dados);
  console.log("ok", nome);
};

const frase = (n) => `Esta é a frase número ${n} do capítulo, com acentuação (ação, órgão, você) para testar ` +
  "a leitura confortável, a hifenização automática e a busca que ignora acentos.";
const paragrafo = (cap, i) => Array.from({ length: 4 }, (_, k) => frase(cap * 100 + i * 4 + k)).join(" ");

// ---------- TXT em Windows-1252 (arquivo antigo do Windows) ----------
const txt = Array.from({ length: 40 }, (_, i) => paragrafo(1, i)).join("\r\n\r\n");
salvar("antigo-windows1252.txt", Buffer.from(new TextDecoder("utf-8").decode(Buffer.from(txt)), "latin1"));

// ---------- Markdown ----------
let md = "# Manual do Usuário\n\nIntrodução com **negrito**, _itálico_ e [link](https://exemplo.com).\n\n";
for (let c = 1; c <= 5; c++) {
  md += `## Capítulo ${c}\n\n` + Array.from({ length: 6 }, (_, i) => paragrafo(c, i)).join("\n\n") + "\n\n";
  md += `### Seção ${c}.1\n\n- item um\n- item dois\n\n\`\`\`js\nconst capitulo = ${c};\n\`\`\`\n\n`;
}
md += "| Coluna A | Coluna B |\n|---|---|\n| 1 | 2 |\n\n<script>alert('xss')</script>\n";
salvar("manual.md", md);

// ---------- Código ----------
salvar("exemplo.py", "def soma(a, b):\n    \"\"\"Soma dois números.\"\"\"\n    return a + b\n\nprint(soma(2, 3))\n");

// ---------- CSV em Windows-1252 com ; ----------
salvar("vendas.csv", Buffer.from("Produto;Preço;Quantidade\nPão francês;0,75;120\nCafé;12,90;8\nAçúcar;5,49;15\n", "latin1"));

// ---------- XLSX com 2 abas ----------
{
  const livro = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(livro, XLSX.utils.aoa_to_sheet([
    ["Mês", "Receita", "Despesa"], ["Janeiro", 1000, 800], ["Fevereiro", 1200, 850], ["Março", 1500, 900]
  ]), "Resumo");
  XLSX.utils.book_append_sheet(livro, XLSX.utils.aoa_to_sheet(
    [["Código", "Descrição"], ...Array.from({ length: 50 }, (_, i) => [i + 1, `Item ${i + 1} — descrição`])]
  ), "Itens");
  salvar("financeiro.xlsx", XLSX.write(livro, { type: "buffer", bookType: "xlsx" }));
}

// ---------- DOCX ----------
{
  const filhos = [new Paragraph({ text: "Contrato de Prestação de Serviços", heading: HeadingLevel.HEADING_1 })];
  for (let c = 1; c <= 4; c++) {
    filhos.push(new Paragraph({ text: `Cláusula ${c}`, heading: HeadingLevel.HEADING_2 }));
    for (let i = 0; i < 5; i++) {
      filhos.push(new Paragraph({ children: [new TextRun({ text: paragrafo(c, i), bold: i === 0 })] }));
    }
  }
  salvar("contrato.docx", await Packer.toBuffer(new Document({ sections: [{ children: filhos }] })));
}

// ---------- ODT ----------
{
  const zip = new JSZip();
  zip.file("mimetype", "application/vnd.oasis.opendocument.text", { compression: "STORE" });
  let corpo = "";
  for (let c = 1; c <= 3; c++) {
    corpo += `<text:h text:outline-level="1">Parte ${c}</text:h>`;
    for (let i = 0; i < 4; i++) corpo += `<text:p>${paragrafo(c, i)}</text:p>`;
  }
  corpo += "<text:list><text:list-item><text:p>Lista A</text:p></text:list-item></text:list>";
  zip.file("content.xml", `<?xml version="1.0" encoding="UTF-8"?>
<office:document-content xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0"
 xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0">
<office:body><office:text>${corpo}</office:text></office:body></office:document-content>`);
  salvar("relatorio.odt", await zip.generateAsync({ type: "nodebuffer" }));
}

// ---------- PPTX (só o texto dos slides) ----------
{
  const zip = new JSZip();
  zip.file("[Content_Types].xml", "<?xml version=\"1.0\"?><Types xmlns=\"http://schemas.openxmlformats.org/package/2006/content-types\"/>");
  for (let s = 1; s <= 3; s++) {
    zip.file(`ppt/slides/slide${s}.xml`, `<?xml version="1.0"?><p:sld xmlns:p="p" xmlns:a="a"><a:p><a:r><a:t>Título do slide ${s}</a:t></a:r></a:p>` +
      `<a:p><a:r><a:t>Tópico ${s}.1 com acentuação</a:t></a:r></a:p></p:sld>`);
  }
  salvar("apresentacao.pptx", await zip.generateAsync({ type: "nodebuffer" }));
}

// ---------- EPUB 3 com 4 capítulos ----------
{
  const zip = new JSZip();
  zip.file("mimetype", "application/epub+zip", { compression: "STORE" });
  zip.file("META-INF/container.xml", `<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
<rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>`);
  const caps = [1, 2, 3, 4];
  for (const c of caps) {
    const ps = Array.from({ length: 25 }, (_, i) => `<p>${paragrafo(c, i)}</p>`).join("\n");
    zip.file(`OEBPS/cap${c}.xhtml`, `<?xml version="1.0" encoding="UTF-8"?><!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" lang="pt-BR"><head><title>Capítulo ${c}</title>
<style>p { font-family: Courier; text-align: right; }</style></head>
<body><h1 id="c${c}">Capítulo ${c}: O começo da jornada</h1>${ps}<p><a href="https://exemplo.com">link externo</a></p></body></html>`);
  }
  zip.file("OEBPS/nav.xhtml", `<?xml version="1.0" encoding="UTF-8"?><!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><head><title>Sumário</title></head>
<body><nav epub:type="toc"><ol>${caps.map((c) => `<li><a href="cap${c}.xhtml">Capítulo ${c}</a></li>`).join("")}</ol></nav></body></html>`);
  zip.file("OEBPS/content.opf", `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="id">
<metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="id">docstudio-teste</dc:identifier>
<dc:title>Livro de Teste</dc:title><dc:language>pt-BR</dc:language><meta property="dcterms:modified">2026-12-12T00:00:00Z</meta></metadata>
<manifest><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
${caps.map((c) => `<item id="cap${c}" href="cap${c}.xhtml" media-type="application/xhtml+xml"/>`).join("\n")}</manifest>
<spine>${caps.map((c) => `<itemref idref="cap${c}"/>`).join("")}</spine></package>`);
  salvar("livro.epub", await zip.generateAsync({ type: "nodebuffer", mimeType: "application/epub+zip" }));
}

// ---------- PDF de 6 páginas com sumário (marcadores) feito à mão ----------
{
  const winAnsi = (s) => Buffer.from(s, "latin1").toString("latin1")
    .replace(/[\\()]/g, (m) => "\\" + m)
    .replace(/[\u0080-ÿ]/g, (m) => "\\" + m.charCodeAt(0).toString(8));
  const paginas = 6;
  const objetos = [];
  const add = (txt) => {
    objetos.push(txt);
    return objetos.length;
  };
  const catalogo = add(null);
  const raizPaginas = add(null);
  const fonte = add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
  const idsPaginas = [];
  for (let p = 1; p <= paginas; p++) {
    let fluxo = `BT /F1 20 Tf 60 780 Td (${winAnsi(`Capítulo ${Math.ceil(p / 2)} - página ${p}`)}) Tj ET\n`;
    for (let l = 0; l < 30; l++) {
      fluxo += `BT /F1 11 Tf 60 ${740 - l * 22} Td (${winAnsi(`Linha ${l + 1}: relatório de ação número ${p * 100 + l}.`)}) Tj ET\n`;
    }
    const conteudo = add(`<< /Length ${Buffer.byteLength(fluxo, "latin1")} >>\nstream\n${fluxo}endstream`);
    idsPaginas.push(add(`<< /Type /Page /Parent ${raizPaginas} 0 R /MediaBox [0 0 595 842] ` +
      `/Resources << /Font << /F1 ${fonte} 0 R >> >> /Contents ${conteudo} 0 R >>`));
  }
  const contorno = add(null);
  const marcadores = [1, 3, 5].map((p, i) => ({ p, titulo: `Capítulo ${i + 1}` }));
  const idsMarc = marcadores.map(() => add(null));
  marcadores.forEach((m, i) => {
    objetos[idsMarc[i] - 1] = `<< /Title (${winAnsi(m.titulo)}) /Parent ${contorno} 0 R ` +
      `${i > 0 ? `/Prev ${idsMarc[i - 1]} 0 R ` : ""}${i < idsMarc.length - 1 ? `/Next ${idsMarc[i + 1]} 0 R ` : ""}` +
      `/Dest [${idsPaginas[m.p - 1]} 0 R /Fit] >>`;
  });
  objetos[contorno - 1] = `<< /Type /Outlines /First ${idsMarc[0]} 0 R /Last ${idsMarc.at(-1)} 0 R /Count ${idsMarc.length} >>`;
  objetos[catalogo - 1] = `<< /Type /Catalog /Pages ${raizPaginas} 0 R /Outlines ${contorno} 0 R /PageMode /UseOutlines >>`;
  objetos[raizPaginas - 1] = `<< /Type /Pages /Kids [${idsPaginas.map((i) => `${i} 0 R`).join(" ")}] /Count ${paginas} >>`;

  let saida = "%PDF-1.4\n%\xe2\xe3\xcf\xd3\n";
  const posicoes = [];
  objetos.forEach((o, i) => {
    posicoes.push(Buffer.byteLength(saida, "latin1"));
    saida += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = Buffer.byteLength(saida, "latin1");
  saida += `xref\n0 ${objetos.length + 1}\n0000000000 65535 f \n` +
    posicoes.map((p) => `${String(p).padStart(10, "0")} 00000 n \n`).join("") +
    `trailer\n<< /Size ${objetos.length + 1} /Root ${catalogo} 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  salvar("relatorio.pdf", Buffer.from(saida, "latin1"));
}

console.log("Amostras em", pasta);
