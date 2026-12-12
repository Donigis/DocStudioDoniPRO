// Editor de planilhas: grade com rolagem (só as linhas visíveis são desenhadas), barra de fórmula, abas,
// fórmulas (SOMA, MÉDIA, SE...), AutoSoma, inserir/excluir/ordenar linhas e colunas, largura, desfazer/refazer.
// No celular: toque na célula e digite na barra de cima. Escrevendo uma fórmula, tocar noutra célula põe o endereço dela.
import "../styles/editor.css";
import { estado, emitir, ouvir } from "../core/estado.js";
import { empilharVoltar } from "../core/plataforma.js";
import { desenharIcones } from "../core/icones.js";
import { escapeHtml, extensaoDe } from "../core/util.js";
import { obterDocumento, salvarConteudoEditado, renomearDocumento, marcarAberto } from "../storage/banco.js";
import { criarAutoSave } from "../storage/autosave.js";
import { menuAcoes, pedirTexto, confirmar as perguntar, abrirFolha } from "../ui/modais.js";
import { mostrarToast } from "../ui/toast.js";
import {
  criarCalculador, nomeCelula, colunaParaLetras, letrasParaColuna, ajustarReferencias, deslocarReferencias,
  ehFormula, ehErro, AJUDA_FUNCOES
} from "./formulas.js";
import { normalizarPlanilha, planilhaParaGravar, LIMITE_COLUNAS, LIMITE_LINHAS, LARGURA_PADRAO } from "./planilha-dados.js";

const ALTURA_LINHA = 36;
const ALTURA_CABECALHO = 30;
const LARGURA_CAB_LINHA = 48;
const SOBRA_LINHAS = 12; // linhas desenhadas além das visíveis (rolagem sem piscar)
const MAX_DESFAZER = 80;

let sessao = null;

// ---------------------------------------------------------------------------------------------------------------
// TELA
// ---------------------------------------------------------------------------------------------------------------

function montarTela(doc) {
  const app = document.getElementById("app");
  app.innerHTML = `
    <div id="editor-planilha" class="tela-editor">
      <header class="editor-topo">
        <div class="max-w-5xl mx-auto px-1 h-14 flex items-center gap-0.5">
          <button type="button" data-acao="voltar" aria-label="Voltar para a biblioteca" class="toque rounded-xl">
            <i data-lucide="arrow-left" class="w-5 h-5"></i></button>
          <button type="button" data-acao="renomear" class="min-w-0 flex-1 text-left px-1 min-h-[44px]" aria-label="Renomear">
            <span data-nome class="block text-sm font-bold truncate">${escapeHtml(doc.nome)}</span>
            <span data-status class="block text-[11px] texto-suave truncate">Salvo</span>
          </button>
          <button type="button" data-acao="ler" aria-label="Ver em modo leitura" title="Modo leitura" class="toque rounded-xl">
            <i data-lucide="book-open" class="w-5 h-5"></i></button>
          <button type="button" data-acao="menu" aria-label="Mais opções" class="toque rounded-xl">
            <i data-lucide="ellipsis-vertical" class="w-5 h-5"></i></button>
        </div>
      </header>
      <div class="barra-formula">
        <button type="button" data-ir-para class="ref-celula" aria-label="Ir para a célula">A1</button>
        <span class="fx-rotulo" aria-hidden="true">fx</span>
        <input data-entrada type="text" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="next"
               aria-label="Conteúdo da célula" placeholder="Toque e digite (fórmula começa com =)" />
        <button type="button" data-ok class="toque rounded-xl" aria-label="Confirmar"><i data-lucide="check" class="w-5 h-5"></i></button>
      </div>
      <div class="planilha-grade" data-grade tabindex="-1"></div>
      <div class="abas-planilha no-scrollbar" data-abas role="tablist" aria-label="Abas"></div>
      <nav class="editor-ferramentas no-scrollbar" data-ferramentas role="toolbar" aria-label="Ferramentas da planilha">
        <button type="button" class="botao-barra" data-ferr="desfazer" aria-label="Desfazer"><i data-lucide="undo-2" class="w-5 h-5"></i></button>
        <button type="button" class="botao-barra" data-ferr="refazer" aria-label="Refazer"><i data-lucide="redo-2" class="w-5 h-5"></i></button>
        <span class="separador-barra" aria-hidden="true"></span>
        <button type="button" class="botao-barra" data-ferr="funcoes" aria-label="Inserir função"><i data-lucide="square-function" class="w-5 h-5"></i></button>
        <button type="button" class="botao-barra" data-ferr="autosoma" aria-label="AutoSoma"><i data-lucide="sigma" class="w-5 h-5"></i></button>
        <span class="separador-barra" aria-hidden="true"></span>
        <button type="button" class="botao-barra" data-ferr="linha" aria-label="Opções da linha"><i data-lucide="rows-3" class="w-5 h-5"></i></button>
        <button type="button" class="botao-barra" data-ferr="coluna" aria-label="Opções da coluna"><i data-lucide="columns-3" class="w-5 h-5"></i></button>
        <button type="button" class="botao-barra" data-ferr="apagar" aria-label="Apagar a célula"><i data-lucide="eraser" class="w-5 h-5"></i></button>
      </nav>
    </div>`;
  return app.querySelector("#editor-planilha");
}

// ---------------------------------------------------------------------------------------------------------------
// MEDIDAS E DESENHO DA GRADE
// ---------------------------------------------------------------------------------------------------------------

function largura(s, c) {
  const l = s.planilha.larguras[s.aba] || {};
  return l[c] || LARGURA_PADRAO;
}

function maiorColuna(linhas) {
  let n = 0;
  for (const l of linhas) if (l.length > n) n = l.length;
  return n;
}

function dimensoes(s) {
  return {
    linhas: Math.min(LIMITE_LINHAS + 50, Math.max(s.linhas.length + 40, s.sel.l + 30, 80)),
    colunas: Math.min(LIMITE_COLUNAS, Math.max(maiorColuna(s.linhas) + 6, s.sel.c + 4, 12))
  };
}

function cru(s, l, c) {
  const linha = s.linhas[l];
  return linha ? linha[c] ?? "" : "";
}

/** Monta a tabela (cabeçalho e larguras). O corpo é redesenhado conforme a rolagem. */
function desenharGrade(s) {
  const grade = s.raiz.querySelector("[data-grade]");
  const { colunas } = dimensoes(s);
  s.totalColunas = colunas;
  let larguraTotal = LARGURA_CAB_LINHA;
  let cols = `<col style="width:${LARGURA_CAB_LINHA}px">`;
  let cab = '<th class="canto" aria-hidden="true"></th>';
  for (let c = 0; c < colunas; c++) {
    const w = largura(s, c);
    larguraTotal += w;
    cols += `<col style="width:${w}px">`;
    cab += `<th data-cab-c="${c}" class="${c === s.sel.c ? "cab-ativo" : ""}">${colunaParaLetras(c)}</th>`;
  }
  grade.innerHTML = `
    <table class="tabela-planilha" style="width:${larguraTotal}px">
      <colgroup>${cols}</colgroup>
      <thead><tr>${cab}</tr></thead>
      <tbody data-corpo></tbody>
    </table>`;
  s.janela = null;
  desenharCorpo(s, true);
}

function desenharCorpo(s, forcar = false) {
  const grade = s.raiz.querySelector("[data-grade]");
  const corpo = grade.querySelector("[data-corpo]");
  if (!corpo) return;
  const { linhas: total } = dimensoes(s);
  const visiveis = Math.ceil((grade.clientHeight || 600) / ALTURA_LINHA);
  const primeira = Math.max(0, Math.floor(grade.scrollTop / ALTURA_LINHA) - SOBRA_LINHAS);
  // arredonda em blocos para não redesenhar a cada pixel de rolagem
  const inicio = Math.floor(primeira / 8) * 8;
  const fim = Math.min(total, inicio + visiveis + SOBRA_LINHAS * 2 + 8);
  if (!forcar && s.janela && s.janela.inicio === inicio && s.janela.fim === fim && s.janela.total === total) return;
  s.janela = { inicio, fim, total };

  const colunas = s.totalColunas;
  let html = inicio > 0 ? `<tr class="espaco" style="height:${inicio * ALTURA_LINHA}px"><td colspan="${colunas + 1}"></td></tr>` : "";
  for (let l = inicio; l < fim; l++) {
    html += `<tr><th data-cab-l="${l}" class="cab-linha${l === s.sel.l ? " cab-ativo" : ""}">${l + 1}</th>`;
    for (let c = 0; c < colunas; c++) {
      const bruto = cru(s, l, c);
      let classe = "";
      let texto = "";
      if (bruto !== "") {
        const v = s.calc.valor(l, c);
        texto = s.calc.texto(l, c);
        if (ehErro(v)) classe = "erro";
        else if (s.calc.ehNumero(l, c)) classe = "num";
        if (ehFormula(bruto)) classe += " formula";
      }
      if (l === s.sel.l && c === s.sel.c) classe += " sel";
      html += `<td data-l="${l}" data-c="${c}"${classe ? ` class="${classe.trim()}"` : ""}>${escapeHtml(texto)}</td>`;
    }
    html += "</tr>";
  }
  if (fim < total) html += `<tr class="espaco" style="height:${(total - fim) * ALTURA_LINHA}px"><td colspan="${colunas + 1}"></td></tr>`;
  corpo.innerHTML = html;
}

/** Troca só a marcação da célula selecionada (sem redesenhar a grade). */
function marcarSelecao(s, anterior) {
  const grade = s.raiz.querySelector("[data-grade]");
  if (anterior) {
    grade.querySelector(`td[data-l="${anterior.l}"][data-c="${anterior.c}"]`)?.classList.remove("sel");
    grade.querySelector(`[data-cab-l="${anterior.l}"]`)?.classList.remove("cab-ativo");
    grade.querySelector(`[data-cab-c="${anterior.c}"]`)?.classList.remove("cab-ativo");
  }
  grade.querySelector(`td[data-l="${s.sel.l}"][data-c="${s.sel.c}"]`)?.classList.add("sel");
  grade.querySelector(`[data-cab-l="${s.sel.l}"]`)?.classList.add("cab-ativo");
  grade.querySelector(`[data-cab-c="${s.sel.c}"]`)?.classList.add("cab-ativo");
}

function rolarAteSelecao(s) {
  const grade = s.raiz.querySelector("[data-grade]");
  const topo = ALTURA_CABECALHO + s.sel.l * ALTURA_LINHA;
  let esquerda = LARGURA_CAB_LINHA;
  for (let c = 0; c < s.sel.c; c++) esquerda += largura(s, c);
  const w = largura(s, s.sel.c);
  const visivelTopo = grade.scrollTop + ALTURA_CABECALHO;
  const visivelBaixo = grade.scrollTop + grade.clientHeight;
  if (topo < visivelTopo) grade.scrollTop = topo - ALTURA_CABECALHO;
  else if (topo + ALTURA_LINHA > visivelBaixo) grade.scrollTop = topo + ALTURA_LINHA - grade.clientHeight + 4;
  const visivelEsq = grade.scrollLeft + LARGURA_CAB_LINHA;
  const visivelDir = grade.scrollLeft + grade.clientWidth;
  if (esquerda < visivelEsq) grade.scrollLeft = esquerda - LARGURA_CAB_LINHA;
  else if (esquerda + w > visivelDir) grade.scrollLeft = esquerda + w - grade.clientWidth + 4;
}

// ---------------------------------------------------------------------------------------------------------------
// SELEÇÃO E EDIÇÃO
// ---------------------------------------------------------------------------------------------------------------

function entrada(s) {
  return s.raiz.querySelector("[data-entrada]");
}

function editando(s) {
  return document.activeElement === entrada(s);
}

/** A célula que o campo está editando agora (o campo só grava nela). */
function marcarEdicao(s) {
  s.edicao = { aba: s.aba, l: s.sel.l, c: s.sel.c };
}

function edicaoNaSelecao(s) {
  return Boolean(s.edicao) && s.edicao.aba === s.aba && s.edicao.l === s.sel.l && s.edicao.c === s.sel.c;
}

function atualizarBarraFormula(s) {
  s.raiz.querySelector("[data-ir-para]").textContent = nomeCelula(s.sel.l, s.sel.c);
  // fora de edição, ou o teclado ficou aberto e a seleção mudou: o campo passa a mostrar a célula nova
  if (!editando(s) || !edicaoNaSelecao(s)) {
    entrada(s).value = cru(s, s.sel.l, s.sel.c);
    if (editando(s)) marcarEdicao(s);
  }
  s.valorAntesDeEditar = cru(s, s.sel.l, s.sel.c);
}

function selecionar(s, l, c, { rolar = true } = {}) {
  const nl = Math.max(0, Math.min(LIMITE_LINHAS - 1, l));
  const nc = Math.max(0, Math.min(LIMITE_COLUNAS - 1, c));
  const anterior = { ...s.sel };
  s.sel = { l: nl, c: nc };
  s.ultimaRef = null;
  const { colunas } = dimensoes(s);
  if (colunas > s.totalColunas) desenharGrade(s);
  else if (nl >= (s.janela ? s.janela.total : 0) - 5) desenharCorpo(s, true);
  marcarSelecao(s, anterior);
  atualizarBarraFormula(s);
  if (rolar) {
    rolarAteSelecao(s);
    desenharCorpo(s);
    marcarSelecao(s, null);
  }
}

function registrarDesfazer(s) {
  s.desfazer.push({ aba: s.aba, linhas: JSON.stringify(s.linhas), larguras: JSON.stringify(s.planilha.larguras[s.aba] || {}), sel: { ...s.sel } });
  if (s.desfazer.length > MAX_DESFAZER) s.desfazer.shift();
  s.refazer = [];
  atualizarBotoes(s);
}

function restaurar(s, de, para) {
  const passo = de.pop();
  if (!passo) return;
  para.push({ aba: passo.aba, linhas: JSON.stringify(s.planilha.abas[passo.aba]),
    larguras: JSON.stringify(s.planilha.larguras[passo.aba] || {}), sel: { ...s.sel } });
  s.planilha.abas[passo.aba] = JSON.parse(passo.linhas);
  s.planilha.larguras[passo.aba] = JSON.parse(passo.larguras);
  if (s.aba !== passo.aba) {
    s.aba = passo.aba;
    desenharAbas(s);
  }
  s.linhas = s.planilha.abas[s.aba];
  s.sel = passo.sel;
  depoisDeMudar(s, { redesenharTudo: true });
}

function atualizarBotoes(s) {
  s.raiz.querySelector('[data-ferr="desfazer"]').disabled = !s.desfazer.length;
  s.raiz.querySelector('[data-ferr="refazer"]').disabled = !s.refazer.length;
}

function depoisDeMudar(s, { redesenharTudo = false } = {}) {
  s.calc = criarCalculador(s.linhas);
  if (redesenharTudo) desenharGrade(s);
  else desenharCorpo(s, true);
  marcarSelecao(s, null);
  atualizarBarraFormula(s);
  atualizarBotoes(s);
  mostrarStatus(s);
  s.autosave.agendar();
}

function garantirCelula(s, l, c) {
  while (s.linhas.length <= l) s.linhas.push([]);
  const linha = s.linhas[l];
  while (linha.length <= c) linha.push("");
}

function definirCelula(s, l, c, valor) {
  if (cru(s, l, c) === valor) return false;
  registrarDesfazer(s);
  garantirCelula(s, l, c);
  s.linhas[l][c] = valor;
  return true;
}

/** Grava o que está na barra de fórmula. mover: "baixo" | "direita" | null */
function confirmar(s, mover = null) {
  const valor = entrada(s).value;
  // segurança: com o campo aberto, só grava na célula em que a edição começou
  if (!editando(s) || edicaoNaSelecao(s)) {
    const mudou = definirCelula(s, s.sel.l, s.sel.c, valor);
    if (mudou) depoisDeMudar(s);
    s.valorAntesDeEditar = valor;
  }
  if (mover === "baixo") selecionar(s, s.sel.l + 1, s.sel.c);
  else if (mover === "direita") selecionar(s, s.sel.l, s.sel.c + 1);
  if (mover) {
    entrada(s).value = cru(s, s.sel.l, s.sel.c);
    if (editando(s)) marcarEdicao(s);
  }
}

function comecarEdicao(s, inicial = null) {
  const campo = entrada(s);
  if (inicial !== null) campo.value = inicial;
  marcarEdicao(s); // não depende do evento "focus" (ele pode chegar atrasado)
  campo.focus();
  const fim = campo.value.length;
  campo.setSelectionRange(fim, fim);
}

function cancelarEdicao(s) {
  entrada(s).value = s.valorAntesDeEditar ?? cru(s, s.sel.l, s.sel.c);
  entrada(s).blur();
}

/** Escrevendo fórmula: tocar numa célula põe o endereço dela no cursor. */
function podeInserirReferencia(s) {
  const campo = entrada(s);
  if (!editando(s) || !campo.value.startsWith("=")) return false;
  const antes = campo.value.slice(0, campo.selectionStart);
  if (s.ultimaRef && antes.endsWith(s.ultimaRef)) return true;
  return /[=(;:+\-*/^&<>,]\s*$/.test(antes);
}

function inserirReferencia(s, l, c) {
  const campo = entrada(s);
  const ref = nomeCelula(l, c);
  let inicio = campo.selectionStart;
  const fim = campo.selectionEnd;
  // tocou em outra célula logo depois: troca o endereço anterior pelo novo
  if (s.ultimaRef && campo.value.slice(0, inicio).endsWith(s.ultimaRef)) inicio -= s.ultimaRef.length;
  campo.value = campo.value.slice(0, inicio) + ref + campo.value.slice(fim);
  const pos = inicio + ref.length;
  campo.setSelectionRange(pos, pos);
  s.ultimaRef = ref;
  s.raiz.querySelectorAll("td.ref-escolhida").forEach((td) => td.classList.remove("ref-escolhida"));
  s.raiz.querySelector(`td[data-l="${l}"][data-c="${c}"]`)?.classList.add("ref-escolhida");
}

// ---------------------------------------------------------------------------------------------------------------
// LINHAS, COLUNAS, ORDENAR, LARGURA
// ---------------------------------------------------------------------------------------------------------------

function ajustarFormulas(s, mudanca) {
  for (const linha of s.linhas) {
    for (let c = 0; c < linha.length; c++) {
      if (ehFormula(linha[c])) linha[c] = ajustarReferencias(linha[c], mudanca);
    }
  }
}

function inserirLinha(s, indice) {
  registrarDesfazer(s);
  ajustarFormulas(s, { eixo: "linha", indice, quantidade: 1 });
  while (s.linhas.length < indice) s.linhas.push([]);
  s.linhas.splice(indice, 0, []);
  s.sel = { l: indice, c: s.sel.c };
  depoisDeMudar(s);
}

function excluirLinha(s, indice) {
  if (indice >= s.linhas.length) return;
  registrarDesfazer(s);
  s.linhas.splice(indice, 1);
  ajustarFormulas(s, { eixo: "linha", indice, quantidade: -1 });
  if (!s.linhas.length) s.linhas.push([""]);
  depoisDeMudar(s);
}

function inserirColuna(s, indice) {
  registrarDesfazer(s);
  ajustarFormulas(s, { eixo: "coluna", indice, quantidade: 1 });
  for (const linha of s.linhas) {
    if (linha.length > indice) linha.splice(indice, 0, "");
  }
  const larguras = s.planilha.larguras[s.aba] || {};
  const novas = {};
  for (const [k, v] of Object.entries(larguras)) novas[Number(k) >= indice ? Number(k) + 1 : k] = v;
  s.planilha.larguras[s.aba] = novas;
  s.sel = { l: s.sel.l, c: indice };
  depoisDeMudar(s, { redesenharTudo: true });
}

function excluirColuna(s, indice) {
  registrarDesfazer(s);
  for (const linha of s.linhas) {
    if (linha.length > indice) linha.splice(indice, 1);
  }
  ajustarFormulas(s, { eixo: "coluna", indice, quantidade: -1 });
  const larguras = s.planilha.larguras[s.aba] || {};
  const novas = {};
  for (const [k, v] of Object.entries(larguras)) {
    const n = Number(k);
    if (n < indice) novas[n] = v;
    else if (n > indice) novas[n - 1] = v;
  }
  s.planilha.larguras[s.aba] = novas;
  depoisDeMudar(s, { redesenharTudo: true });
}

/** Ordena pela coluna (a linha 1 fica fixa como título). Números antes de textos; vazias no fim. */
function ordenar(s, coluna, crescente) {
  if (s.linhas.length < 3) return;
  registrarDesfazer(s);
  const calc = s.calc;
  const itens = s.linhas.slice(1).map((linha, i) => ({ linha, origem: i + 1, valor: calc.valor(i + 1, coluna) }));
  const peso = (v) => (v === "" || v == null ? 2 : typeof v === "number" || (v && typeof v.valueOf() === "number") ? 0 : 1);
  itens.sort((a, b) => {
    const pa = peso(a.valor);
    const pb = peso(b.valor);
    if (pa !== pb) return pa - pb; // vazias sempre no fim
    if (pa === 2) return a.origem - b.origem;
    let r;
    if (pa === 0) r = Number(a.valor) - Number(b.valor);
    else r = String(a.valor).localeCompare(String(b.valor), "pt-BR", { sensitivity: "base", numeric: true });
    if (r === 0) return a.origem - b.origem;
    return crescente ? r : -r;
  });
  const novas = [s.linhas[0]];
  itens.forEach((item, i) => {
    const destino = i + 1;
    novas.push(item.linha.map((v) => (ehFormula(v) ? deslocarReferencias(v, destino - item.origem) : v)));
  });
  s.planilha.abas[s.aba] = novas;
  s.linhas = novas;
  depoisDeMudar(s);
  mostrarToast(crescente ? "Ordenado do menor para o maior" : "Ordenado do maior para o menor", "sucesso", 1800);
}

function definirLargura(s, coluna, px) {
  registrarDesfazer(s);
  s.planilha.larguras[s.aba] = s.planilha.larguras[s.aba] || {};
  if (px === LARGURA_PADRAO) delete s.planilha.larguras[s.aba][coluna];
  else s.planilha.larguras[s.aba][coluna] = px;
  depoisDeMudar(s, { redesenharTudo: true });
}

function menuLinha(s, l = s.sel.l) {
  menuAcoes({
    titulo: `Linha ${l + 1}`,
    itens: [
      { icone: "arrow-up", rotulo: "Inserir linha acima", acao: () => inserirLinha(s, l) },
      { icone: "arrow-down", rotulo: "Inserir linha abaixo", acao: () => inserirLinha(s, l + 1) },
      { icone: "trash-2", rotulo: `Excluir a linha ${l + 1}`, perigo: true, acao: () => excluirLinha(s, l) }
    ]
  });
}

function menuColuna(s, c = s.sel.c) {
  const letra = colunaParaLetras(c);
  const w = largura(s, c);
  menuAcoes({
    titulo: `Coluna ${letra}`,
    itens: [
      { icone: "arrow-down-a-z", rotulo: `Ordenar por ${letra}: menor → maior (linha 1 fica fixa)`, acao: () => ordenar(s, c, true) },
      { icone: "arrow-down-z-a", rotulo: `Ordenar por ${letra}: maior → menor (linha 1 fica fixa)`, acao: () => ordenar(s, c, false) },
      { icone: "arrow-left", rotulo: "Inserir coluna à esquerda", acao: () => inserirColuna(s, c) },
      { icone: "arrow-right", rotulo: "Inserir coluna à direita", acao: () => inserirColuna(s, c + 1) },
      { icone: "move-horizontal", rotulo: `Largura (agora ${w}px)`, acao: () => escolherLargura(s, c) },
      { icone: "trash-2", rotulo: `Excluir a coluna ${letra}`, perigo: true, acao: () => excluirColuna(s, c) }
    ]
  });
}

function escolherLargura(s, c) {
  menuAcoes({
    titulo: `Largura da coluna ${colunaParaLetras(c)}`,
    itens: [
      { icone: "minus", rotulo: "Estreita (72px)", acao: () => definirLargura(s, c, 72) },
      { icone: "columns-2", rotulo: `Normal (${LARGURA_PADRAO}px)`, acao: () => definirLargura(s, c, LARGURA_PADRAO) },
      { icone: "plus", rotulo: "Larga (180px)", acao: () => definirLargura(s, c, 180) },
      { icone: "expand", rotulo: "Muito larga (280px)", acao: () => definirLargura(s, c, 280) }
    ]
  });
}

/** Σ: soma os números logo acima (ou à esquerda) da célula selecionada. */
function autoSoma(s) {
  const { l, c } = s.sel;
  let inicio = l - 1;
  while (inicio >= 0 && cru(s, inicio, c) !== "" && s.calc.ehNumero(inicio, c)) inicio--;
  if (inicio < l - 1) {
    entrada(s).value = `=SOMA(${nomeCelula(inicio + 1, c)}:${nomeCelula(l - 1, c)})`;
    confirmar(s);
    return;
  }
  let esq = c - 1;
  while (esq >= 0 && cru(s, l, esq) !== "" && s.calc.ehNumero(l, esq)) esq--;
  if (esq < c - 1) {
    entrada(s).value = `=SOMA(${nomeCelula(l, esq + 1)}:${nomeCelula(l, c - 1)})`;
    confirmar(s);
    return;
  }
  comecarEdicao(s, "=SOMA(");
  mostrarToast("Toque nas células ou digite a faixa, ex.: A2:A10", "info", 3000);
}

function escolherFuncao(s) {
  const lista = document.createElement("div");
  lista.className = "flex flex-col gap-1";
  lista.innerHTML = AJUDA_FUNCOES.map((f, i) => `
    <button type="button" data-funcao="${i}" class="text-left px-3 py-2 min-h-[52px] rounded-2xl
            hover:bg-slate-100 dark:hover:bg-slate-800">
      <span class="block text-sm font-bold">${escapeHtml(f.nome)} <span class="font-normal texto-suave">— ${escapeHtml(f.descricao)}</span></span>
      <span class="block text-xs texto-suave font-mono">${escapeHtml(f.exemplo)}</span>
    </button>`).join("") +
    `<p class="text-xs texto-suave px-3 pt-2">Separe os itens com ponto e vírgula (;). Operações: + − * / ^ e &amp; (juntar textos).</p>`;
  const folha = abrirFolha({ titulo: "Inserir função", corpo: lista });
  lista.addEventListener("click", (e) => {
    const botao = e.target.closest("[data-funcao]");
    if (!botao) return;
    const f = AJUDA_FUNCOES[Number(botao.dataset.funcao)];
    folha.fechar();
    setTimeout(() => {
      const campo = entrada(s);
      const atual = campo.value;
      if (atual.startsWith("=")) {
        const pos = campo.selectionStart ?? atual.length;
        campo.value = `${atual.slice(0, pos)}${f.nome}(${atual.slice(pos)}`;
        comecarEdicao(s);
        const novo = pos + f.nome.length + 1;
        campo.setSelectionRange(novo, novo);
      } else {
        comecarEdicao(s, `=${f.nome}(`);
      }
    }, 220);
  });
}

async function irPara(s) {
  const resposta = await pedirTexto({ titulo: "Ir para a célula", rotulo: "Endereço (ex.: B12)", valor: nomeCelula(s.sel.l, s.sel.c), textoOk: "Ir" });
  if (!resposta) return;
  const m = /^\s*([A-Za-z]{1,3})\s*(\d{1,6})\s*$/.exec(resposta);
  if (!m) {
    mostrarToast("Endereço inválido. Use letra + número, como B12", "aviso");
    return;
  }
  selecionar(s, Number(m[2]) - 1, letrasParaColuna(m[1]));
}

// ---------------------------------------------------------------------------------------------------------------
// ABAS
// ---------------------------------------------------------------------------------------------------------------

function desenharAbas(s) {
  const barra = s.raiz.querySelector("[data-abas]");
  barra.innerHTML = s.planilha.ordem.map((nome) => `
    <button type="button" role="tab" data-aba="${escapeHtml(nome)}" aria-selected="${nome === s.aba}"
            class="aba-planilha">${escapeHtml(nome)}${nome === s.aba ? ' <i data-lucide="chevron-up" class="w-3.5 h-3.5 inline"></i>' : ""}</button>`)
    .join("") + `<button type="button" data-nova-aba class="aba-planilha nova" aria-label="Nova aba">
      <i data-lucide="plus" class="w-4 h-4"></i></button>`;
  desenharIcones(barra);
}

function trocarAba(s, nome) {
  if (editando(s)) {
    confirmar(s);
    entrada(s).blur();
  }
  s.aba = nome;
  s.linhas = s.planilha.abas[nome];
  s.sel = { l: 0, c: 0 };
  s.calc = criarCalculador(s.linhas);
  const grade = s.raiz.querySelector("[data-grade]");
  grade.scrollTop = 0;
  grade.scrollLeft = 0;
  desenharAbas(s);
  desenharGrade(s);
  atualizarBarraFormula(s);
  mostrarStatus(s);
}

function nomeLivre(s, base) {
  let n = s.planilha.ordem.length + 1;
  let nome = `${base}${n}`;
  while (s.planilha.ordem.includes(nome)) nome = `${base}${++n}`;
  return nome;
}

function novaAba(s) {
  const nome = nomeLivre(s, "Planilha");
  s.planilha.ordem.push(nome);
  s.planilha.abas[nome] = [[""]];
  s.planilha.larguras[nome] = {};
  trocarAba(s, nome);
  s.autosave.agendar();
}

function menuAba(s, nome) {
  const i = s.planilha.ordem.indexOf(nome);
  const itens = [
    {
      icone: "pencil", rotulo: "Renomear aba",
      acao: async () => {
        const novo = await pedirTexto({ titulo: "Renomear aba", valor: nome });
        if (!novo || novo === nome) return;
        if (s.planilha.ordem.includes(novo)) {
          mostrarToast("Já existe uma aba com esse nome", "aviso");
          return;
        }
        s.planilha.ordem[i] = novo;
        s.planilha.abas[novo] = s.planilha.abas[nome];
        s.planilha.larguras[novo] = s.planilha.larguras[nome] || {};
        delete s.planilha.abas[nome];
        delete s.planilha.larguras[nome];
        s.desfazer = s.desfazer.filter((p) => p.aba !== nome);
        s.refazer = s.refazer.filter((p) => p.aba !== nome);
        trocarAba(s, novo);
        s.autosave.agendar();
      }
    },
    {
      icone: "copy", rotulo: "Duplicar aba",
      acao: () => {
        const novo = nomeLivre(s, `${nome} (cópia) `.replace(/\s+$/, " "));
        s.planilha.ordem.splice(i + 1, 0, novo);
        s.planilha.abas[novo] = JSON.parse(JSON.stringify(s.planilha.abas[nome]));
        s.planilha.larguras[novo] = { ...(s.planilha.larguras[nome] || {}) };
        trocarAba(s, novo);
        s.autosave.agendar();
      }
    }
  ];
  if (i > 0) {
    itens.push({ icone: "chevron-left", rotulo: "Mover para a esquerda", acao: () => moverAba(s, i, -1) });
  }
  if (i < s.planilha.ordem.length - 1) {
    itens.push({ icone: "chevron-right", rotulo: "Mover para a direita", acao: () => moverAba(s, i, 1) });
  }
  if (s.planilha.ordem.length > 1) {
    itens.push({
      icone: "trash-2", rotulo: "Excluir aba", perigo: true,
      acao: async () => {
        const ok = await perguntar({
          titulo: "Excluir aba?",
          mensagem: `A aba "${nome}" e tudo o que está nela serão apagados.`,
          textoOk: "Excluir", perigo: true
        });
        if (!ok) return;
        s.planilha.ordem.splice(i, 1);
        delete s.planilha.abas[nome];
        delete s.planilha.larguras[nome];
        s.desfazer = s.desfazer.filter((p) => p.aba !== nome);
        s.refazer = s.refazer.filter((p) => p.aba !== nome);
        trocarAba(s, s.planilha.ordem[Math.max(0, i - 1)]);
        s.autosave.agendar();
      }
    });
  }
  menuAcoes({ titulo: `Aba "${nome}"`, itens });
}

function moverAba(s, i, passo) {
  const [aba] = s.planilha.ordem.splice(i, 1);
  s.planilha.ordem.splice(i + passo, 0, aba);
  desenharAbas(s);
  s.autosave.agendar();
}

// ---------------------------------------------------------------------------------------------------------------
// STATUS, MENU, TECLADO
// ---------------------------------------------------------------------------------------------------------------

function mostrarStatus(s, texto) {
  if (texto) s.statusSalvo = texto;
  const usadas = s.linhas.filter((l) => l.some((c) => c !== "")).length;
  const abas = s.planilha.ordem.length;
  s.raiz.querySelector("[data-status]").textContent =
    `${s.statusSalvo} • ${usadas} linha${usadas === 1 ? "" : "s"} preenchida${usadas === 1 ? "" : "s"}` +
    (abas > 1 ? ` • ${abas} abas` : "");
}

async function renomear(s) {
  const nome = await pedirTexto({ titulo: "Renomear", rotulo: "Nome da planilha", valor: s.doc.nome, selecionarSemExtensao: true });
  if (!nome || nome === s.doc.nome) return;
  const final = extensaoDe(nome) ? nome : `${nome}.${s.doc.ext || "xlsx"}`;
  await renomearDocumento(s.doc.id, final);
  s.doc.nome = final;
  s.raiz.querySelector("[data-nome]").textContent = final;
}

function abrirMenu(s) {
  const exportar = async (opcoes) => {
    if (editando(s)) confirmar(s);
    await s.autosave.salvarAgora();
    const { exportarDocumento } = await import("../export/exportar.js");
    exportarDocumento(s.doc.id, { ...opcoes, aba: s.aba });
  };
  menuAcoes({
    titulo: s.doc.nome,
    itens: [
      { icone: "file-down", rotulo: "Exportar (Excel, CSV, PDF)", acao: () => exportar({}) },
      { icone: "share-2", rotulo: "Compartilhar", acao: () => exportar({ acao: "compartilhar" }) },
      { icone: "book-open", rotulo: "Ver em modo leitura", acao: () => irParaLeitura(s) },
      { icone: "pencil", rotulo: "Renomear", acao: () => renomear(s) },
      { icone: "search", rotulo: "Ir para a célula...", acao: () => irPara(s) }
    ]
  });
}

async function irParaLeitura(s) {
  const id = s.doc.id;
  await fecharEditorPlanilha({ irParaHome: false });
  const { abrirDocumento } = await import("../ui/workspace.js");
  await abrirDocumento(id);
}

function ligarTecladoFisico(s) {
  const aoTeclar = (e) => {
    if (sessao !== s || document.querySelector("[role=dialog]")) return;
    const campo = entrada(s);
    if (e.target === campo) {
      if (e.key === "Enter") {
        e.preventDefault();
        confirmar(s, "baixo");
      } else if (e.key === "Tab") {
        e.preventDefault();
        confirmar(s, "direita");
      } else if (e.key === "Escape") {
        e.preventDefault();
        cancelarEdicao(s);
      }
      return;
    }
    if (e.target && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.nodeName)) return;
    const mover = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1], Tab: [0, 1] }[e.key];
    if (mover) {
      e.preventDefault();
      selecionar(s, s.sel.l + mover[0], s.sel.c + mover[1]);
    } else if (e.key === "Enter" || e.key === "F2") {
      e.preventDefault();
      comecarEdicao(s);
    } else if (e.key === "Delete" || e.key === "Backspace") {
      e.preventDefault();
      if (definirCelula(s, s.sel.l, s.sel.c, "")) depoisDeMudar(s);
    } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
      e.preventDefault();
      restaurar(s, s.desfazer, s.refazer);
    } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") {
      e.preventDefault();
      restaurar(s, s.refazer, s.desfazer);
    } else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      comecarEdicao(s, e.key);
    }
  };
  document.addEventListener("keydown", aoTeclar);
  return () => document.removeEventListener("keydown", aoTeclar);
}

function ligarTeclado(s) {
  const vv = window.visualViewport;
  const ajustar = () => {
    const teclado = vv ? Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop)) : 0;
    s.raiz.style.setProperty("--teclado", `${teclado}px`);
    s.raiz.classList.toggle("com-teclado", teclado > 60);
    desenharCorpo(s);
  };
  ajustar();
  if (!vv) return () => {};
  vv.addEventListener("resize", ajustar);
  return () => vv.removeEventListener("resize", ajustar);
}

// ---------------------------------------------------------------------------------------------------------------
// ABRIR E FECHAR
// ---------------------------------------------------------------------------------------------------------------

/**
 * @param {string} id
 * @param {{ planilha: object, aviso?: string }} opcoes
 */
export async function abrirEditorPlanilha(id, { planilha, aviso }) {
  const doc = await obterDocumento(id);
  if (!doc) {
    mostrarToast("Planilha não encontrada", "erro");
    return;
  }
  if (sessao) await fecharEditorPlanilha({ irParaHome: false });
  estado.tela = "editor";
  estado.docAbertoId = id;
  await marcarAberto(id);

  const p = normalizarPlanilha(planilha);
  const s = {
    doc,
    planilha: p,
    aba: p.ordem[0],
    linhas: p.abas[p.ordem[0]],
    sel: { l: 0, c: 0 },
    raiz: montarTela(doc),
    desfazer: [],
    refazer: [],
    statusSalvo: "Salvo",
    ultimaRef: null,
    janela: null,
    limpezas: []
  };
  s.calc = criarCalculador(s.linhas);
  sessao = s;
  desenharIcones(s.raiz);

  s.autosave = criarAutoSave(
    () => salvarConteudoEditado(id, { planilha: planilhaParaGravar(s.planilha) }),
    { nome: `planilha:${id}`, atraso: 900 }
  );
  s.limpezas.push(ouvir("autosave:status", (info) => {
    if (!info || info.nome !== `planilha:${id}` || sessao !== s) return;
    if (info.status === "pendente") mostrarStatus(s, "Editando...");
    else if (info.status === "salvando") mostrarStatus(s, "Salvando...");
    else if (info.status === "salvo") mostrarStatus(s, "Salvo");
    else if (info.status === "erro") {
      mostrarStatus(s, "⚠ Não salvo");
      mostrarToast("Não deu para salvar. Tentando de novo...", "erro");
      setTimeout(() => s.autosave.agendar(), 3000);
    }
  }));

  desenharAbas(s);
  desenharGrade(s);
  atualizarBarraFormula(s);
  atualizarBotoes(s);
  mostrarStatus(s);

  const grade = s.raiz.querySelector("[data-grade]");
  let quadro = 0;
  grade.addEventListener("scroll", () => {
    cancelAnimationFrame(quadro);
    quadro = requestAnimationFrame(() => {
      desenharCorpo(s);
      marcarSelecao(s, null);
    });
  }, { passive: true });

  // Escrevendo fórmula: o toque na célula vira endereço e o teclado não fecha
  grade.addEventListener("pointerdown", (e) => {
    const td = e.target.closest("td[data-l]");
    // guarda a célula tocada: se a edição for gravada agora, a grade é redesenhada antes do "click"
    s.toqueEm = td ? { l: Number(td.dataset.l), c: Number(td.dataset.c), quando: Date.now() } : null;
    if (td && podeInserirReferencia(s)) {
      e.preventDefault();
      inserirReferencia(s, Number(td.dataset.l), Number(td.dataset.c));
      s.inseriuNoToque = true;
    } else {
      s.inseriuNoToque = false;
    }
  });
  grade.addEventListener("click", (e) => {
    if (s.inseriuNoToque) {
      s.inseriuNoToque = false;
      return;
    }
    const td = e.target.closest("td[data-l]");
    const tocado = td
      ? { l: Number(td.dataset.l), c: Number(td.dataset.c) }
      : s.toqueEm && Date.now() - s.toqueEm.quando < 1500 && !e.target.closest("th") ? s.toqueEm : null;
    s.toqueEm = null;
    if (tocado) {
      const { l, c } = tocado;
      // tocar de novo na célula já selecionada = editar (abre o teclado)
      if (l === s.sel.l && c === s.sel.c) {
        if (!editando(s)) comecarEdicao(s); // já editando a própria célula: continua, teclado aberto
      } else {
        // o campo ainda está com o foco (alguns teclados não soltam): grava na célula certa antes de trocar
        if (editando(s)) {
          confirmar(s);
          entrada(s).blur();
        }
        selecionar(s, l, c, { rolar: false });
      }
      return;
    }
    const cabC = e.target.closest("[data-cab-c]");
    if (cabC) {
      selecionar(s, s.sel.l, Number(cabC.dataset.cabC), { rolar: false });
      menuColuna(s, Number(cabC.dataset.cabC));
      return;
    }
    const cabL = e.target.closest("[data-cab-l]");
    if (cabL) {
      selecionar(s, Number(cabL.dataset.cabL), s.sel.c, { rolar: false });
      menuLinha(s, Number(cabL.dataset.cabL));
    }
  });
  grade.addEventListener("dblclick", (e) => {
    if (e.target.closest("td[data-l]")) comecarEdicao(s);
  });

  const campo = entrada(s);
  campo.addEventListener("focus", () => {
    s.valorAntesDeEditar = cru(s, s.sel.l, s.sel.c);
    if (!edicaoNaSelecao(s)) {
      // tocou direto no campo da barra: edita a célula selecionada, com o que ela tem
      campo.value = cru(s, s.sel.l, s.sel.c);
      marcarEdicao(s);
    }
    s.raiz.classList.add("editando-celula");
  });
  campo.addEventListener("blur", () => {
    s.raiz.classList.remove("editando-celula");
    s.raiz.querySelectorAll("td.ref-escolhida").forEach((td) => td.classList.remove("ref-escolhida"));
    if (sessao === s && edicaoNaSelecao(s) && campo.value !== cru(s, s.sel.l, s.sel.c)) {
      definirCelula(s, s.sel.l, s.sel.c, campo.value) && depoisDeMudar(s);
    }
    s.edicao = null;
    if (sessao === s) campo.value = cru(s, s.sel.l, s.sel.c);
  });
  campo.addEventListener("input", () => {
    s.ultimaRef = null;
    // mostra na célula enquanto digita
    const td = s.raiz.querySelector(`td[data-l="${s.sel.l}"][data-c="${s.sel.c}"]`);
    if (td) td.textContent = campo.value;
  });

  const naoRoubarFoco = (e) => {
    if (e.target.closest("button")) e.preventDefault();
  };
  for (const seletor of ["[data-ferramentas]", ".barra-formula [data-ok]"]) {
    s.raiz.querySelector(seletor).addEventListener("pointerdown", naoRoubarFoco);
    s.raiz.querySelector(seletor).addEventListener("mousedown", naoRoubarFoco);
  }
  s.raiz.querySelector("[data-ok]").addEventListener("click", () => {
    confirmar(s);
    campo.blur();
  });
  s.raiz.querySelector("[data-ir-para]").addEventListener("click", () => irPara(s));

  s.raiz.querySelector("[data-ferramentas]").addEventListener("click", (e) => {
    const botao = e.target.closest("[data-ferr]");
    if (!botao || botao.disabled) return;
    const acao = botao.dataset.ferr;
    if (acao === "desfazer") restaurar(s, s.desfazer, s.refazer);
    else if (acao === "refazer") restaurar(s, s.refazer, s.desfazer);
    else if (acao === "funcoes") escolherFuncao(s);
    else if (acao === "autosoma") autoSoma(s);
    else if (acao === "linha") {
      if (editando(s)) confirmar(s);
      campo.blur();
      menuLinha(s);
    } else if (acao === "coluna") {
      if (editando(s)) confirmar(s);
      campo.blur();
      menuColuna(s);
    } else if (acao === "apagar") {
      campo.value = "";
      if (definirCelula(s, s.sel.l, s.sel.c, "")) depoisDeMudar(s);
    }
  });

  s.raiz.querySelector("[data-abas]").addEventListener("click", (e) => {
    if (e.target.closest("[data-nova-aba]")) {
      novaAba(s);
      return;
    }
    const botao = e.target.closest("[data-aba]");
    if (!botao) return;
    const nome = botao.dataset.aba;
    if (nome === s.aba) menuAba(s, nome);
    else trocarAba(s, nome);
  });

  s.raiz.querySelector("header").addEventListener("click", (e) => {
    const botao = e.target.closest("[data-acao]");
    if (!botao) return;
    const acao = botao.dataset.acao;
    if (acao === "voltar") fecharEditorPlanilha();
    else if (acao === "renomear") renomear(s);
    else if (acao === "ler") irParaLeitura(s);
    else if (acao === "menu") abrirMenu(s);
  });

  s.limpezas.push(ligarTecladoFisico(s));
  s.limpezas.push(ligarTeclado(s));
  s.limpezas.push(empilharVoltar(() => fecharEditorPlanilha({ peloVoltar: true })));
  if (aviso) mostrarToast(aviso, "aviso", 5000);
  emitir("documento:aberto", id);
}

export async function fecharEditorPlanilha({ peloVoltar = false, irParaHome = true } = {}) {
  const s = sessao;
  if (!s) return;
  if (editando(s)) confirmar(s);
  sessao = null;
  try {
    await s.autosave.encerrar();
  } catch (erro) {
    console.error("Falha ao salvar ao fechar:", erro);
    mostrarToast("Atenção: a última mudança pode não ter sido salva", "erro", 4500);
  }
  const limpezas = peloVoltar ? s.limpezas.slice(0, -1) : s.limpezas;
  limpezas.forEach((fn) => fn());
  emitir("documento:fechado", s.doc.id);
  if (irParaHome) {
    estado.tela = "home";
    estado.docAbertoId = null;
    emitir("navegar:home");
  }
}
