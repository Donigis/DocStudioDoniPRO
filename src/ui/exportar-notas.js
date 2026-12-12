// Exporta os destaques, notas e marcadores de um documento em Markdown (.md), texto (.txt) ou PDF,
// e pergunta se é para salvar em Documentos ou compartilhar (WhatsApp, e-mail, Drive...).
import { CORES_DESTAQUE } from "../readers/ancoras.js";
import { escapeHtml, nomeSemExtensao } from "../core/util.js";
import { entregarArquivo } from "../export/entregar.js";
import { menuAcoes } from "./modais.js";
import { mostrarToast } from "./toast.js";
import { comCarregando } from "./carregando.js";

function dataHora(ms) {
  return new Date(ms).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
}

function nomeCor(cor) {
  return (CORES_DESTAQUE[cor] || CORES_DESTAQUE.amarelo).nome;
}

export function gerarMarkdown({ doc, destaques, marcadores }) {
  const linhas = [
    `# Anotações — ${doc.nome}`,
    "",
    `_Exportado pelo DocStudio PRO em ${dataHora(Date.now())}_`,
    "",
    `## Destaques e notas (${destaques.length})`,
    ""
  ];
  if (!destaques.length) linhas.push("_Nenhum destaque._", "");
  for (const d of destaques) {
    if (d.local) linhas.push(`### ${d.local}`, "");
    linhas.push(...d.texto.split("\n").map((l) => `> ${l}`), "");
    if (d.nota) linhas.push(`**Nota:** ${d.nota.replace(/\n/g, "  \n")}`, "");
    linhas.push(`_${nomeCor(d.cor)} • ${dataHora(d.criadoEm)}_`, "", "---", "");
  }
  linhas.push(`## Marcadores (${marcadores.length})`, "");
  if (!marcadores.length) linhas.push("_Nenhum marcador._");
  for (const m of marcadores) linhas.push(`- ${m.rotulo || "Marcador"} — ${dataHora(m.criadoEm)}`);
  return `${linhas.join("\n")}\n`;
}

export function gerarTexto({ doc, destaques, marcadores }) {
  const linhas = [
    `ANOTAÇÕES — ${doc.nome}`,
    `Exportado pelo DocStudio PRO em ${dataHora(Date.now())}`,
    "",
    `DESTAQUES E NOTAS (${destaques.length})`,
    "=".repeat(40),
    ""
  ];
  if (!destaques.length) linhas.push("Nenhum destaque.", "");
  destaques.forEach((d, i) => {
    linhas.push(`${i + 1}. ${d.local ? `[${d.local}] ` : ""}"${d.texto}"`);
    if (d.nota) linhas.push(`   Nota: ${d.nota.replace(/\n/g, "\n         ")}`);
    linhas.push(`   ${nomeCor(d.cor)} • ${dataHora(d.criadoEm)}`, "");
  });
  linhas.push(`MARCADORES (${marcadores.length})`, "=".repeat(40));
  if (!marcadores.length) linhas.push("Nenhum marcador.");
  for (const m of marcadores) linhas.push(`- ${m.rotulo || "Marcador"} (${dataHora(m.criadoEm)})`);
  return `${linhas.join("\r\n")}\r\n`;
}

function htmlParaPdf({ doc, destaques, marcadores }) {
  const itens = destaques.map((d) => {
    const cor = (CORES_DESTAQUE[d.cor] || CORES_DESTAQUE.amarelo).ponto;
    return `
      <div style="border-left:5px solid ${cor}; padding:6px 0 6px 12px; margin:0 0 14px; page-break-inside:avoid">
        ${d.local ? `<div style="font-size:10px; color:#64748b; margin-bottom:3px">${escapeHtml(d.local)}</div>` : ""}
        <div style="font-size:12.5px; line-height:1.5">${escapeHtml(d.texto)}</div>
        ${d.nota ? `<div style="font-size:12px; margin-top:6px; padding:6px 8px; background:#f1f5f9; border-radius:6px;
          white-space:pre-wrap"><b>Nota:</b> ${escapeHtml(d.nota)}</div>` : ""}
        <div style="font-size:9.5px; color:#94a3b8; margin-top:4px">${nomeCor(d.cor)} • ${dataHora(d.criadoEm)}</div>
      </div>`;
  }).join("");
  const listaMarcadores = marcadores.map((m) => `
    <li style="margin-bottom:4px">${escapeHtml(m.rotulo || "Marcador")}
      <span style="color:#94a3b8">— ${dataHora(m.criadoEm)}</span></li>`).join("");
  return `
    <div style="font-family: Inter, Arial, sans-serif; color:#0f172a; background:#fff; padding:4px 2px; width:180mm">
      <h1 style="font-size:20px; margin:0 0 4px">Anotações</h1>
      <div style="font-size:13px; font-weight:600; margin-bottom:2px">${escapeHtml(doc.nome)}</div>
      <div style="font-size:10px; color:#64748b; margin-bottom:18px">Exportado pelo DocStudio PRO em ${dataHora(Date.now())}</div>
      <h2 style="font-size:15px; margin:0 0 10px">Destaques e notas (${destaques.length})</h2>
      ${itens || '<p style="font-size:12px; color:#64748b">Nenhum destaque.</p>'}
      <h2 style="font-size:15px; margin:18px 0 8px">Marcadores (${marcadores.length})</h2>
      ${listaMarcadores ? `<ul style="font-size:12px; padding-left:18px; margin:0">${listaMarcadores}</ul>`
        : '<p style="font-size:12px; color:#64748b">Nenhum marcador.</p>'}
    </div>`;
}

export async function gerarPdf(dados) {
  const { default: html2pdf } = await import("html2pdf.js");
  return html2pdf()
    .set({
      margin: [12, 14, 14, 14],
      image: { type: "jpeg", quality: 0.92 },
      html2canvas: { scale: 2, backgroundColor: "#ffffff", useCORS: false },
      jsPDF: { unit: "mm", format: "a4", orientation: "portrait" },
      pagebreak: { mode: ["css", "legacy"] }
    })
    .from(htmlParaPdf(dados))
    .outputPdf("blob");
}

function entregar(blob, nome) {
  return entregarArquivo(blob, nome, { titulo: "Compartilhar anotações" });
}

/** Pergunta o formato, gera o arquivo e pergunta se salva ou compartilha. */
export function exportarAnotacoes(dados) {
  if (!dados.destaques.length && !dados.marcadores.length) {
    mostrarToast("Ainda não há destaques nem marcadores para exportar", "aviso");
    return;
  }
  const base = `Anotações - ${nomeSemExtensao(dados.doc.nome)}`;
  menuAcoes({
    titulo: "Exportar anotações",
    itens: [
      {
        icone: "file-text", rotulo: "Markdown (.md)",
        acao: () => entregar(new Blob([gerarMarkdown(dados)], { type: "text/markdown;charset=utf-8" }), `${base}.md`)
      },
      {
        icone: "file-type", rotulo: "Texto simples (.txt)",
        acao: () => entregar(new Blob(["﻿", gerarTexto(dados)], { type: "text/plain;charset=utf-8" }), `${base}.txt`)
      },
      {
        icone: "file-down", rotulo: "PDF",
        acao: async () => {
          try {
            const blob = await comCarregando("Gerando o PDF...", "Pode levar alguns segundos", () => gerarPdf(dados));
            entregar(blob, `${base}.pdf`);
          } catch (erro) {
            console.error("PDF das anotações:", erro);
            mostrarToast("Não deu para gerar o PDF", "erro");
          }
        }
      }
    ]
  });
}
