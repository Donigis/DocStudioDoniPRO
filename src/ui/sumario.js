// Gaveta lateral do leitor com abas: Sumário, Notas (destaques) e Marcadores.
// Cada aba monta o próprio conteúdo; a gaveta só cuida das abas, do Voltar e de abrir/fechar.
import { empilharVoltar } from "../core/plataforma.js";
import { desenharIcones } from "../core/icones.js";
import { escapeHtml } from "../core/util.js";

/**
 * @param {{ abas: Array<{ id: string, rotulo: string, montar: (el: HTMLElement, fechar: () => void) => void }>,
 *           abaInicial?: string }} opcoes
 */
export function abrirGavetaLeitura({ abas, abaInicial }) {
  const fundo = document.createElement("div");
  fundo.className = "gaveta-fundo";
  fundo.innerHTML = `
    <aside class="gaveta" role="dialog" aria-modal="true" aria-label="Sumário e anotações">
      <div class="flex items-center gap-1 px-2 pt-2 pb-1 border-b" style="border-color: var(--cor-borda)">
        <div class="flex-1 flex gap-1 overflow-x-auto" role="tablist">
          ${abas.map((a) => `
            <button type="button" role="tab" data-aba="${a.id}" aria-selected="false"
                    class="aba-gaveta min-h-[44px] px-3 rounded-xl text-sm font-semibold whitespace-nowrap">
              ${escapeHtml(a.rotulo)}</button>`).join("")}
        </div>
        <button type="button" data-fechar aria-label="Fechar" class="toque rounded-xl texto-suave">
          <i data-lucide="x" class="w-5 h-5"></i></button>
      </div>
      <div class="flex-1 overflow-y-auto" data-conteudo></div>
    </aside>`;
  document.body.appendChild(fundo);
  desenharIcones(fundo);
  let areaAtual = fundo.querySelector("[data-conteudo]"); // trocada a cada aba

  let fechado = false;
  let tirar = () => {};
  function fechar() {
    if (fechado) return;
    fechado = true;
    tirar();
    fundo.classList.remove("aberta");
    setTimeout(() => fundo.remove(), 220);
  }
  tirar = empilharVoltar(fechar);

  function mostrarAba(id) {
    const aba = abas.find((a) => a.id === id) || abas[0];
    fundo.querySelectorAll("[data-aba]").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.aba === aba.id)));
    // Troca o elemento inteiro: os ouvintes de clique da aba anterior não ficam pendurados
    const novo = areaAtual.cloneNode(false);
    areaAtual.replaceWith(novo);
    areaAtual = novo;
    aba.montar(novo, fechar);
    desenharIcones(novo);
  }

  fundo.addEventListener("click", (e) => {
    if (e.target === fundo || e.target.closest("[data-fechar]")) return fechar();
    const botaoAba = e.target.closest("[data-aba]");
    if (botaoAba) mostrarAba(botaoAba.dataset.aba);
  });
  mostrarAba(abaInicial || abas[0].id);
  requestAnimationFrame(() => {
    fundo.classList.add("aberta");
    const ativo = areaAtual.querySelector(".item-sumario.atual");
    if (ativo) ativo.scrollIntoView({ block: "center" });
  });
  return {
    fechar,
    /** Remonta a aba aberta (ex.: depois de excluir uma nota). */
    atualizar() {
      const aberta = fundo.querySelector('[data-aba][aria-selected="true"]');
      if (!fechado && aberta) mostrarAba(aberta.dataset.aba);
    }
  };
}

/**
 * Lista do sumário dentro de uma aba.
 * @param {HTMLElement} el
 * @param {{ itens: Array<{ titulo: string, nivel: number, alvo: any }>, atual?: string, vazio?: string,
 *           aoEscolher: (item: object) => void }} opcoes
 * @param {() => void} fechar
 */
export function montarListaSumario(el, { itens, atual = "", vazio, aoEscolher }, fechar) {
  const indiceAtual = atual ? itens.map((i) => i.titulo).lastIndexOf(atual) : -1;
  el.innerHTML = `<nav class="p-2">${itens.length
    ? itens.map((item, i) => `
        <button type="button" data-indice="${i}" class="item-sumario ${i === indiceAtual ? "atual" : ""}"
                style="padding-left:${12 + (item.nivel - 1) * 16}px">
          <span class="${item.nivel === 1 ? "font-semibold" : ""} line-clamp-2">${escapeHtml(item.titulo)}</span>
        </button>`).join("")
    : `<p class="text-sm texto-suave p-4">${escapeHtml(vazio || "Este documento não tem títulos para o sumário.")}</p>`}
  </nav>`;
  el.addEventListener("click", (e) => {
    const botao = e.target.closest("[data-indice]");
    if (!botao) return;
    fechar();
    aoEscolher(itens[Number(botao.dataset.indice)]);
  });
}
