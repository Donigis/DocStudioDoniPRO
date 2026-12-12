// Destaques, notas e marcadores do documento aberto: criar, editar, excluir, listar nas abas da gaveta
// e exportar. Tudo fica no banco (tabelas "anotacoes" e "marcadores") e volta ao reabrir o documento.
import {
  adicionarAnotacao, atualizarAnotacao, listarAnotacoes, excluirAnotacao,
  adicionarMarcador, listarMarcadores, excluirMarcador
} from "../storage/banco.js";
import { CORES_DESTAQUE, textoLimpo } from "../readers/ancoras.js";
import { escapeHtml, formatarDataRelativa } from "../core/util.js";
import { desenharIcones } from "../core/icones.js";
import { abrirFolha, confirmar } from "./modais.js";
import { mostrarToast } from "./toast.js";
import { exportarAnotacoes } from "./exportar-notas.js";

/** Folha com o trecho citado e uma caixa de texto para a nota. Devolve null se cancelar. */
export function pedirNota({ titulo = "Nota", citacao = "", valor = "" }) {
  return new Promise((resolver) => {
    let resposta = null;
    const folha = abrirFolha({
      titulo,
      corpo: `
        <form data-form>
          ${citacao ? `<blockquote class="text-sm texto-suave border-l-4 pl-3 mb-3 line-clamp-4"
                         style="border-color: var(--cor-destaque)">${escapeHtml(textoLimpo(citacao, 400))}</blockquote>` : ""}
          <textarea rows="5" data-campo placeholder="Escreva sua nota..."
                    class="w-full p-3 rounded-2xl superficie text-base focus:outline-none focus:ring-2
                           focus:ring-blue-500 mb-4 resize-y">${escapeHtml(valor)}</textarea>
          <div class="grid grid-cols-2 gap-2">
            <button type="button" data-nao class="min-h-[48px] rounded-2xl font-semibold superficie">Cancelar</button>
            <button type="submit" class="min-h-[48px] rounded-2xl font-semibold text-white bg-blue-600">Salvar</button>
          </div>
        </form>`,
      aoFechar: () => resolver(resposta)
    });
    const campo = folha.corpo.querySelector("[data-campo]");
    setTimeout(() => campo.focus(), 220);
    folha.corpo.querySelector("[data-nao]").addEventListener("click", () => folha.fechar());
    folha.corpo.querySelector("[data-form]").addEventListener("submit", (e) => {
      e.preventDefault();
      resposta = campo.value.trim();
      folha.fechar();
    });
  });
}

async function copiarTexto(texto) {
  try {
    await navigator.clipboard.writeText(texto);
    mostrarToast("Copiado", "sucesso", 1500);
  } catch (erro) {
    console.warn("Área de transferência:", erro);
    mostrarToast("Não deu para copiar neste aparelho", "erro");
  }
}

/**
 * @param {{ doc: object, leitor: object, aoMudarMarcadores?: () => void }} opcoes
 */
export function criarAnotacoes({ doc, leitor, aoMudarMarcadores }) {
  let destaques = [];
  let marcadores = [];
  let gaveta = null; // gaveta aberta (para atualizar a lista depois de mudar algo)

  function ordenar(lista) {
    return lista.slice().sort((a, b) => {
      const mesmoTipo = a.ancora && b.ancora && a.ancora.tipo === b.ancora.tipo;
      const r = mesmoTipo && leitor.compararAncoras ? leitor.compararAncoras(a.ancora, b.ancora) : 0;
      return r || a.criadoEm - b.criadoEm;
    });
  }

  async function recarregar() {
    destaques = ordenar(await listarAnotacoes(doc.id));
    marcadores = await listarMarcadores(doc.id);
    if (leitor.definirDestaques) leitor.definirDestaques(destaques);
    if (gaveta) gaveta.atualizar();
    if (aoMudarMarcadores) aoMudarMarcadores();
  }

  function rotulo(ancora) {
    return (leitor.rotuloDaAncora && leitor.rotuloDaAncora(ancora)) || "";
  }

  async function criarDestaque(info, cor, nota = "") {
    await adicionarAnotacao(doc.id, {
      cor,
      texto: textoLimpo(info.texto),
      nota,
      ancora: info.ancora,
      local: rotulo(info.ancora)
    });
    if (leitor.limparSelecao) leitor.limparSelecao();
    await recarregar();
    mostrarToast(nota ? "Nota salva" : "Trecho destacado", "sucesso", 1500);
  }

  async function editarNota(destaque) {
    const nota = await pedirNota({
      titulo: destaque.nota ? "Editar nota" : "Adicionar nota", citacao: destaque.texto, valor: destaque.nota || ""
    });
    if (nota === null) return;
    await atualizarAnotacao(destaque.id, { nota });
    await recarregar();
  }

  async function excluirDestaque(destaque) {
    const ok = await confirmar({
      titulo: "Excluir destaque?",
      mensagem: destaque.nota ? "O destaque e a nota dele serão apagados." : "O destaque será apagado.",
      textoOk: "Excluir",
      perigo: true
    });
    if (!ok) return;
    await excluirAnotacao(destaque.id);
    await recarregar();
  }

  /** Folha que abre ao tocar num destaque: trocar cor, nota, copiar, excluir. */
  function abrirDestaque(id) {
    const destaque = destaques.find((d) => d.id === id);
    if (!destaque) return;
    const corpo = document.createElement("div");
    corpo.innerHTML = `
      <blockquote class="text-sm border-l-4 pl-3 mb-3 line-clamp-5"
                  style="border-color:${(CORES_DESTAQUE[destaque.cor] || CORES_DESTAQUE.amarelo).ponto}">
        ${escapeHtml(destaque.texto)}</blockquote>
      ${destaque.nota ? `<p class="text-sm mb-3 whitespace-pre-wrap p-3 rounded-2xl superficie">${escapeHtml(destaque.nota)}</p>` : ""}
      <p class="text-xs font-semibold texto-suave mb-1.5">Cor</p>
      <div class="flex gap-2 mb-3">
        ${Object.entries(CORES_DESTAQUE).map(([cor, c]) => `
          <button type="button" data-cor="${cor}" aria-label="${c.nome}" aria-pressed="${cor === destaque.cor}"
                  class="toque rounded-2xl ${cor === destaque.cor ? "ring-2 ring-blue-500" : ""}">
            <span class="w-7 h-7 rounded-full" style="background:${c.ponto}"></span></button>`).join("")}
      </div>
      <div class="flex flex-col gap-1">
        <button type="button" data-acao="nota" class="flex items-center gap-3 min-h-[52px] px-3 rounded-2xl text-left font-medium">
          <i data-lucide="sticky-note" class="w-5 h-5"></i>${destaque.nota ? "Editar nota" : "Adicionar nota"}</button>
        <button type="button" data-acao="copiar" class="flex items-center gap-3 min-h-[52px] px-3 rounded-2xl text-left font-medium">
          <i data-lucide="copy" class="w-5 h-5"></i>Copiar texto</button>
        <button type="button" data-acao="excluir" class="flex items-center gap-3 min-h-[52px] px-3 rounded-2xl text-left font-medium text-rose-600">
          <i data-lucide="trash-2" class="w-5 h-5"></i>Excluir destaque</button>
      </div>`;
    const folha = abrirFolha({ titulo: destaque.local || "Destaque", corpo });
    desenharIcones(corpo);
    corpo.addEventListener("click", async (e) => {
      const cor = e.target.closest("[data-cor]");
      if (cor) {
        folha.fechar();
        await atualizarAnotacao(destaque.id, { cor: cor.dataset.cor });
        await recarregar();
        return;
      }
      const acao = e.target.closest("[data-acao]");
      if (!acao) return;
      folha.fechar();
      setTimeout(() => {
        if (acao.dataset.acao === "nota") editarNota(destaque);
        else if (acao.dataset.acao === "copiar") copiarTexto(destaque.texto);
        else if (acao.dataset.acao === "excluir") excluirDestaque(destaque);
      }, 210);
    });
  }

  // ---------- Marcadores ----------

  function marcadorAqui() {
    const p = leitor.progresso();
    return marcadores.find((m) => m.posicao && m.posicao.paginaTela === p.pagina && m.posicao.totalTela === p.total);
  }

  async function alternarMarcador() {
    const existente = marcadorAqui();
    if (existente) {
      await excluirMarcador(existente.id);
      await recarregar();
      mostrarToast("Marcador removido", "info", 1500);
      return;
    }
    const p = leitor.progresso();
    const capitulo = (leitor.capituloAtual && leitor.capituloAtual()) || "";
    const onde = p.total > 1 ? `${p.rotulo || "Pág."} ${p.pagina} de ${p.total}` : "";
    const partes = [capitulo, onde, `${Math.round(p.fracao * 100)}%`].filter(Boolean);
    await adicionarMarcador(doc.id, {
      rotulo: partes.join(" • "),
      posicao: { ...leitor.posicao(), paginaTela: p.pagina, totalTela: p.total }
    });
    await recarregar();
    mostrarToast("Página marcada", "sucesso", 1500);
  }

  // ---------- Abas da gaveta ----------

  function montarAbaNotas(el, fechar) {
    if (!destaques.length) {
      el.innerHTML = `
        <div class="p-6 text-center texto-suave text-sm">
          <i data-lucide="highlighter" class="w-10 h-10 mx-auto mb-3 opacity-60"></i>
          <p class="font-semibold mb-1" style="color: var(--cor-texto)">Nenhum destaque ainda</p>
          <p>Selecione um trecho do texto (toque e segure) e escolha uma cor ou uma nota.</p>
        </div>`;
      return;
    }
    const comNota = destaques.filter((d) => d.nota).length;
    el.innerHTML = `
      <div class="flex items-center justify-between gap-2 px-4 py-2">
        <p class="text-xs texto-suave">${destaques.length} destaque(s) • ${comNota} com nota</p>
        <button type="button" data-exportar class="min-h-[44px] px-3 rounded-xl text-sm font-semibold inline-flex
                items-center gap-1.5" style="color: var(--cor-destaque)">
          <i data-lucide="file-down" class="w-4 h-4"></i>Exportar</button>
      </div>
      <div class="px-3 pb-4 flex flex-col gap-2">
        ${destaques.map((d) => {
          const cor = (CORES_DESTAQUE[d.cor] || CORES_DESTAQUE.amarelo).ponto;
          return `
          <article data-id="${d.id}" class="rounded-2xl border p-3 cursor-pointer"
                   style="border-color: var(--cor-borda); border-left: 5px solid ${cor}">
            <p class="text-[11px] texto-suave mb-1 truncate">${escapeHtml(d.local || "Trecho")} • ${escapeHtml(formatarDataRelativa(d.criadoEm))}</p>
            <p class="text-sm line-clamp-4">${escapeHtml(d.texto)}</p>
            ${d.nota ? `<p class="text-sm mt-2 p-2 rounded-xl superficie whitespace-pre-wrap line-clamp-6">
              <i data-lucide="sticky-note" class="w-3.5 h-3.5 inline -mt-0.5"></i> ${escapeHtml(d.nota)}</p>` : ""}
            <div class="flex justify-end gap-1 mt-1">
              <button type="button" data-acao="nota" aria-label="${d.nota ? "Editar nota" : "Adicionar nota"}"
                      class="toque rounded-xl texto-suave"><i data-lucide="pencil" class="w-4 h-4"></i></button>
              <button type="button" data-acao="excluir" aria-label="Excluir destaque"
                      class="toque rounded-xl texto-suave"><i data-lucide="trash-2" class="w-4 h-4"></i></button>
            </div>
          </article>`;
        }).join("")}
      </div>`;
    el.addEventListener("click", (e) => {
      if (e.target.closest("[data-exportar]")) {
        fechar();
        setTimeout(() => exportarAnotacoes({ doc, destaques, marcadores }), 230);
        return;
      }
      const cartao = e.target.closest("[data-id]");
      if (!cartao) return;
      const destaque = destaques.find((d) => d.id === Number(cartao.dataset.id));
      if (!destaque) return;
      const acao = e.target.closest("[data-acao]");
      if (acao && acao.dataset.acao === "nota") return editarNota(destaque);
      if (acao && acao.dataset.acao === "excluir") return excluirDestaque(destaque);
      fechar();
      leitor.irParaAncora(destaque.ancora, destaque.id);
    });
  }

  function montarAbaMarcadores(el, fechar) {
    const aqui = marcadorAqui();
    el.innerHTML = `
      <div class="p-3">
        <button type="button" data-alternar class="w-full min-h-[48px] rounded-2xl font-semibold text-sm inline-flex
                items-center justify-center gap-2 ${aqui ? "superficie" : "bg-blue-600 text-white"}">
          <i data-lucide="${aqui ? "bookmark-check" : "bookmark-plus"}" class="w-5 h-5"></i>
          ${aqui ? "Tirar o marcador desta página" : "Marcar esta página"}</button>
      </div>
      ${marcadores.length ? `<div class="px-3 pb-4 flex flex-col gap-1">
        ${marcadores.map((m) => `
          <div data-id="${m.id}" class="flex items-center gap-2 rounded-2xl border pl-3 cursor-pointer"
               style="border-color: var(--cor-borda)">
            <i data-lucide="bookmark" class="w-4 h-4 shrink-0" style="color: var(--cor-destaque)"></i>
            <div class="flex-1 min-w-0 py-2">
              <p class="text-sm font-medium truncate">${escapeHtml(m.rotulo || "Marcador")}</p>
              <p class="text-[11px] texto-suave">${escapeHtml(formatarDataRelativa(m.criadoEm))}</p>
            </div>
            <button type="button" data-excluir aria-label="Excluir marcador" class="toque rounded-xl texto-suave">
              <i data-lucide="trash-2" class="w-4 h-4"></i></button>
          </div>`).join("")}
      </div>` : `<p class="px-6 py-4 text-sm texto-suave text-center">Nenhuma página marcada.</p>`}`;
    el.addEventListener("click", async (e) => {
      if (e.target.closest("[data-alternar]")) {
        await alternarMarcador();
        return;
      }
      const linha = e.target.closest("[data-id]");
      if (!linha) return;
      const marcador = marcadores.find((m) => m.id === Number(linha.dataset.id));
      if (!marcador) return;
      if (e.target.closest("[data-excluir]")) {
        await excluirMarcador(marcador.id);
        await recarregar();
        return;
      }
      fechar();
      leitor.restaurar(marcador.posicao);
    });
  }

  return {
    recarregar,
    criarDestaque,
    async anotarSelecao(info) {
      const nota = await pedirNota({ titulo: "Nova nota", citacao: info.texto });
      if (nota === null) return;
      await criarDestaque(info, "amarelo", nota);
    },
    abrirDestaque,
    alternarMarcador,
    temMarcadorAqui: () => Boolean(marcadorAqui()),
    montarAbaNotas,
    montarAbaMarcadores,
    exportar: () => exportarAnotacoes({ doc, destaques, marcadores }),
    totalDestaques: () => destaques.length,
    totalMarcadores: () => marcadores.length,
    /** A gaveta avisa quando abre/fecha para a lista se atualizar sozinha. */
    ligarGaveta(g) {
      gaveta = g;
    },
    copiarTexto
  };
}
