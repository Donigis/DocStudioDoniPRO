// Planilha guardada no banco: { ordem: ["Planilha1", ...], abas: { Planilha1: [["A1", "B1"], ["A2", ...]] },
// larguras?: { Planilha1: { 0: 140 } } }. Cada célula guarda o que a pessoa digitou (fórmulas começam com "=").
// Aqui: abrir .xlsx/.xls/.ods/.csv para editar, e gerar .xlsx, .csv e a tabela HTML (leitura e PDF).
import { escapeHtml } from "../core/util.js";
import {
  criarCalculador, paraNumero, formatarNumero, formulaDoExcel, formulaParaExcel, ehFormula, ehErro, DataSerial
} from "./formulas.js";

export const LIMITE_LINHAS = 20000;
export const LIMITE_COLUNAS = 200;
export const LARGURA_PADRAO = 112;

export function planilhaVazia(nomeAba = "Planilha1") {
  return { ordem: [nomeAba], abas: { [nomeAba]: [[""]] }, larguras: {} };
}

/** Garante o formato (planilhas da fase 2 não tinham "larguras"; abas sem linhas viram [[""]]). */
export function normalizarPlanilha(p) {
  const planilha = p && Array.isArray(p.ordem) && p.ordem.length ? p : planilhaVazia();
  planilha.abas = planilha.abas || {};
  planilha.larguras = planilha.larguras || {};
  for (const nome of planilha.ordem) {
    const linhas = planilha.abas[nome];
    planilha.abas[nome] = Array.isArray(linhas) && linhas.length
      ? linhas.map((l) => (Array.isArray(l) ? l.map((c) => (c == null ? "" : String(c))) : [""]))
      : [[""]];
    planilha.larguras[nome] = planilha.larguras[nome] || {};
  }
  return planilha;
}

/** Tira linhas e colunas vazias do fim (o arquivo gravado fica pequeno). */
export function aparar(linhas) {
  let ultimaLinha = -1;
  let ultimaColuna = -1;
  linhas.forEach((linha, l) => {
    for (let c = linha.length - 1; c >= 0; c--) {
      if (linha[c] !== "" && linha[c] != null) {
        ultimaLinha = l;
        if (c > ultimaColuna) ultimaColuna = c;
        break;
      }
    }
  });
  if (ultimaLinha < 0) return [[""]];
  return linhas.slice(0, ultimaLinha + 1).map((linha) => {
    const nova = linha.slice(0, ultimaColuna + 1);
    while (nova.length < ultimaColuna + 1) nova.push("");
    return nova;
  });
}

export function planilhaParaGravar(planilha) {
  const abas = {};
  for (const nome of planilha.ordem) abas[nome] = aparar(planilha.abas[nome] || [[""]]);
  return { ordem: [...planilha.ordem], abas, larguras: planilha.larguras || {} };
}

// ---------------------------------------------------------------------------------------------------------------
// ABRIR ARQUIVO PARA EDITAR
// ---------------------------------------------------------------------------------------------------------------

function dataParaTexto(data) {
  if (!(data instanceof Date) || Number.isNaN(data.getTime())) return "";
  const dia = String(data.getDate()).padStart(2, "0");
  const mes = String(data.getMonth() + 1).padStart(2, "0");
  const temHora = data.getHours() || data.getMinutes();
  const hora = temHora ? ` ${String(data.getHours()).padStart(2, "0")}:${String(data.getMinutes()).padStart(2, "0")}` : "";
  return `${dia}/${mes}/${data.getFullYear()}${hora}`;
}

function celulaParaTexto(celula) {
  if (!celula) return "";
  if (celula.f) return formulaDoExcel(celula.f);
  switch (celula.t) {
    case "n": {
      // formato com casas fixas ("0.00", "#,##0.00"): mantém "24,90"
      const m = /^(#,##)?0\.(0+)$/.exec(String(celula.z || ""));
      if (m && Number.isFinite(celula.v)) {
        return celula.v.toLocaleString("pt-BR", {
          minimumFractionDigits: m[2].length, maximumFractionDigits: m[2].length, useGrouping: Boolean(m[1])
        });
      }
      return formatarNumero(celula.v);
    }
    case "b":
      return celula.v ? "VERDADEIRO" : "FALSO";
    case "d":
      return dataParaTexto(celula.v);
    case "e":
      return celula.w || "#ERRO!";
    case "z":
      return "";
    default:
      return celula.v == null ? "" : String(celula.v);
  }
}

/**
 * Lê .xlsx/.xls/.ods/.csv no formato do editor (com fórmulas).
 * @returns {Promise<{ planilha: object, cortada: boolean }>}
 */
export async function planilhaDeArquivo(blob, ext) {
  const { lerLivroPlanilha } = await import("../readers/conversores.js");
  const { XLSX, livro } = await lerLivroPlanilha(blob, ext);
  const planilha = { ordem: [], abas: {}, larguras: {} };
  let cortada = false;
  for (const nome of livro.SheetNames) {
    const ws = livro.Sheets[nome];
    planilha.ordem.push(nome);
    planilha.larguras[nome] = {};
    if (!ws || !ws["!ref"]) {
      planilha.abas[nome] = [[""]];
      continue;
    }
    const faixa = XLSX.utils.decode_range(ws["!ref"]);
    const ultimaLinha = Math.min(faixa.e.r, faixa.s.r + LIMITE_LINHAS - 1);
    const ultimaColuna = Math.min(faixa.e.c, LIMITE_COLUNAS - 1);
    if (ultimaLinha < faixa.e.r || ultimaColuna < faixa.e.c) cortada = true;
    const linhas = [];
    for (let r = 0; r <= ultimaLinha; r++) {
      const linha = [];
      for (let c = 0; c <= ultimaColuna; c++) {
        linha.push(r < faixa.s.r ? "" : celulaParaTexto(ws[XLSX.utils.encode_cell({ r, c })]));
      }
      linhas.push(linha);
    }
    (ws["!cols"] || []).forEach((col, i) => {
      if (col && col.wpx && i < LIMITE_COLUNAS) planilha.larguras[nome][i] = Math.max(60, Math.min(400, Math.round(col.wpx)));
    });
    planilha.abas[nome] = aparar(linhas);
  }
  if (!planilha.ordem.length) return { planilha: planilhaVazia(), cortada };
  return { planilha, cortada };
}

// ---------------------------------------------------------------------------------------------------------------
// GERAR .XLSX E .CSV
// ---------------------------------------------------------------------------------------------------------------

const RE_DATA = /^(\d{2})\/(\d{2})\/(\d{4})$/;

/** Célula do SheetJS a partir do que foi digitado (número de verdade, data, %, R$, fórmula com resultado). */
function celulaParaExcel(bruto, calc, l, c) {
  if (ehFormula(bruto)) {
    const v = calc.valor(l, c);
    const f = formulaParaExcel(bruto);
    if (ehErro(v)) return { t: "e", v: 0x0f, f, w: v.codigo };
    if (v instanceof DataSerial) return { t: "n", v: v.dias, f, z: "dd/mm/yyyy" };
    if (typeof v === "number") return { t: "n", v, f };
    if (typeof v === "boolean") return { t: "b", v, f };
    return { t: "s", v: String(v), f };
  }
  const texto = String(bruto);
  const data = RE_DATA.exec(texto.trim());
  if (data) {
    const ms = Date.UTC(Number(data[3]), Number(data[2]) - 1, Number(data[1]));
    return { t: "n", v: (ms - Date.UTC(1899, 11, 30)) / 86400000, z: "dd/mm/yyyy" };
  }
  // "0123" (CEP, telefone, código) continua texto: o Excel tiraria o zero
  if (/^0\d/.test(texto.trim())) return { t: "s", v: texto };
  const n = paraNumero(texto);
  if (!Number.isNaN(n)) {
    if (texto.trim().endsWith("%")) return { t: "n", v: n, z: "0.00%" };
    if (/^R\$/i.test(texto.trim())) return { t: "n", v: n, z: '"R$" #,##0.00' };
    const casas = /,(\d+)$/.exec(texto.trim());
    if (casas) return { t: "n", v: n, z: `${/\.\d{3}/.test(texto) ? "#,##" : ""}0.${"0".repeat(casas[1].length)}` };
    return { t: "n", v: n };
  }
  if (texto.toUpperCase() === "VERDADEIRO") return { t: "b", v: true };
  if (texto.toUpperCase() === "FALSO") return { t: "b", v: false };
  return { t: "s", v: texto };
}

/** @returns {Promise<Blob>} arquivo .xlsx com todas as abas, fórmulas e larguras */
export async function gerarXlsx(planilhaOriginal) {
  const XLSX = await import("xlsx");
  const planilha = normalizarPlanilha(planilhaOriginal);
  const livro = XLSX.utils.book_new();
  for (const nome of planilha.ordem) {
    const linhas = aparar(planilha.abas[nome]);
    const calc = criarCalculador(linhas);
    const ws = {};
    let maxColuna = 0;
    linhas.forEach((linha, l) => {
      linha.forEach((bruto, c) => {
        if (bruto === "" || bruto == null) return;
        ws[XLSX.utils.encode_cell({ r: l, c })] = celulaParaExcel(bruto, calc, l, c);
        if (c > maxColuna) maxColuna = c;
      });
    });
    ws["!ref"] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: Math.max(0, linhas.length - 1), c: maxColuna } });
    const larguras = planilha.larguras[nome] || {};
    ws["!cols"] = Array.from({ length: maxColuna + 1 }, (_, c) => ({ wpx: larguras[c] || LARGURA_PADRAO }));
    // Nome de aba no Excel: até 31 letras, sem : \ / ? * [ ]
    const nomeSeguro = nome.replace(/[:\\/?*[\]]/g, "_").slice(0, 31) || "Planilha";
    XLSX.utils.book_append_sheet(livro, ws, nomeSeguro, true);
  }
  const dados = XLSX.write(livro, { bookType: "xlsx", type: "array", compression: true });
  return new Blob([dados], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
}

function campoCsv(texto) {
  const t = String(texto ?? "");
  return /[;"\r\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
}

/** CSV de uma aba (separador ";" e BOM: abre com acentos certos no Excel brasileiro). Usa os valores calculados. */
export function gerarCsv(planilhaOriginal, nomeAba) {
  const planilha = normalizarPlanilha(planilhaOriginal);
  const aba = nomeAba && planilha.abas[nomeAba] ? nomeAba : planilha.ordem[0];
  const linhas = aparar(planilha.abas[aba]);
  const calc = criarCalculador(linhas);
  const texto = linhas.map((linha, l) => linha.map((_, c) => campoCsv(calc.texto(l, c))).join(";")).join("\r\n");
  return new Blob(["﻿", texto, "\r\n"], { type: "text/csv;charset=utf-8" });
}

// ---------------------------------------------------------------------------------------------------------------
// TABELA HTML (leitor e PDF)
// ---------------------------------------------------------------------------------------------------------------

/**
 * Uma tabela por aba com os valores calculados. A primeira linha vira cabeçalho.
 * @param {{ limite?: number, classeTabela?: string }} opcoes
 */
export function htmlDaPlanilha(planilhaOriginal, { limite = 3000, envolver = true } = {}) {
  const planilha = normalizarPlanilha(planilhaOriginal);
  let html = "";
  for (const nome of planilha.ordem) {
    const linhas = aparar(planilha.abas[nome]);
    html += `<h2>${escapeHtml(nome)}</h2>`;
    if (linhas.length === 1 && linhas[0].every((c) => c === "")) {
      html += '<p class="aviso-leitor">Aba vazia.</p>';
      continue;
    }
    const calc = criarCalculador(linhas);
    const mostrar = Math.min(linhas.length, limite);
    const colunas = Math.max(...linhas.slice(0, mostrar).map((l) => l.length));
    let tabela = "<table class=\"planilha\">";
    for (let l = 0; l < mostrar; l++) {
      const tag = l === 0 ? "th" : "td";
      tabela += "<tr>";
      for (let c = 0; c < colunas; c++) {
        const numero = l > 0 && calc.ehNumero(l, c);
        tabela += `<${tag}${numero ? ' class="num"' : ""}>${escapeHtml(calc.texto(l, c))}</${tag}>`;
      }
      tabela += "</tr>";
    }
    tabela += "</table>";
    html += envolver ? `<div class="tabela-rolavel">${tabela}</div>` : tabela;
    if (linhas.length > limite) {
      html += `<p class="aviso-leitor">Mostrando ${limite} de ${linhas.length} linhas. A planilha inteira abre no editor.</p>`;
    }
  }
  return html || "<p></p>";
}
