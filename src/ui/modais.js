// Folhas (bottom sheet no celular, janela no tablet), confirmação, pedir texto e menu de ações.
// Toda folha aberta entra na pilha do botão Voltar do Android.
import { empilharVoltar } from "../core/plataforma.js";
import { desenharIcones } from "../core/icones.js";
import { escapeHtml } from "../core/util.js";

/**
 * @param {{ titulo: string, corpo: string|Node, aoFechar?: () => void, largura?: string }} opcoes
 * @returns {{ el: HTMLElement, corpo: HTMLElement, fechar: () => void }}
 */
export function abrirFolha({ titulo, corpo, aoFechar, largura = "sm:max-w-md" }) {
  const fundo = document.createElement("div");
  fundo.className = "fixed inset-0 z-[80] bg-slate-950/60 backdrop-blur-sm flex items-end sm:items-center " +
    "justify-center opacity-0 transition-opacity duration-200";
  fundo.innerHTML = `
    <div role="dialog" aria-modal="true" aria-label="${escapeHtml(titulo)}"
         class="superficie w-full ${largura} rounded-t-3xl sm:rounded-3xl shadow-2xl max-h-[88dvh] flex flex-col
                translate-y-6 transition-transform duration-200"
         style="padding-bottom: env(safe-area-inset-bottom)">
      <div class="flex items-center justify-between gap-2 px-5 pt-3 pb-2">
        <h3 class="text-base font-bold truncate">${escapeHtml(titulo)}</h3>
        <button type="button" data-fechar aria-label="Fechar" class="toque rounded-xl texto-suave -mr-2">
          <i data-lucide="x" class="w-5 h-5"></i>
        </button>
      </div>
      <div data-corpo class="px-5 pb-5 overflow-y-auto"></div>
    </div>`;
  const painel = fundo.firstElementChild;
  const areaCorpo = fundo.querySelector("[data-corpo]");
  if (typeof corpo === "string") areaCorpo.innerHTML = corpo;
  else if (corpo) areaCorpo.appendChild(corpo);
  document.body.appendChild(fundo);
  desenharIcones(fundo);

  let fechado = false;
  let tirarDaPilha = () => {};
  function fechar() {
    if (fechado) return;
    fechado = true;
    tirarDaPilha();
    fundo.classList.add("opacity-0");
    painel.classList.add("translate-y-6");
    setTimeout(() => fundo.remove(), 200);
    if (aoFechar) aoFechar();
  }
  tirarDaPilha = empilharVoltar(fechar);

  fundo.addEventListener("click", (e) => {
    if (e.target === fundo || e.target.closest("[data-fechar]")) fechar();
  });
  fundo.addEventListener("keydown", (e) => {
    if (e.key === "Escape") fechar();
  });
  requestAnimationFrame(() => {
    fundo.classList.remove("opacity-0");
    painel.classList.remove("translate-y-6");
  });
  return { el: fundo, corpo: areaCorpo, fechar };
}

/**
 * @param {{ titulo: string, mensagem: string, textoOk?: string, perigo?: boolean }} opcoes
 * @returns {Promise<boolean>}
 */
export function confirmar({ titulo, mensagem, textoOk = "Confirmar", perigo = false }) {
  return new Promise((resolver) => {
    let resposta = false;
    const folha = abrirFolha({
      titulo,
      corpo: `
        <p class="text-sm texto-suave mb-5">${escapeHtml(mensagem)}</p>
        <div class="grid grid-cols-2 gap-2">
          <button type="button" data-nao class="min-h-[48px] rounded-2xl font-semibold superficie">Cancelar</button>
          <button type="button" data-sim class="min-h-[48px] rounded-2xl font-semibold text-white
            ${perigo ? "bg-rose-600" : "bg-blue-600"}">${escapeHtml(textoOk)}</button>
        </div>`,
      aoFechar: () => resolver(resposta)
    });
    folha.corpo.querySelector("[data-nao]").addEventListener("click", () => folha.fechar());
    folha.corpo.querySelector("[data-sim]").addEventListener("click", () => {
      resposta = true;
      folha.fechar();
    });
  });
}

/**
 * @param {{ titulo: string, rotulo?: string, valor?: string, textoOk?: string, selecionarSemExtensao?: boolean }} opcoes
 * @returns {Promise<string|null>} null se cancelar
 */
export function pedirTexto({ titulo, rotulo = "", valor = "", textoOk = "Salvar", selecionarSemExtensao = false }) {
  return new Promise((resolver) => {
    let resposta = null;
    const folha = abrirFolha({
      titulo,
      corpo: `
        <form data-form>
          ${rotulo ? `<label class="block text-xs font-semibold texto-suave mb-1.5" for="campo-texto">${escapeHtml(rotulo)}</label>` : ""}
          <input id="campo-texto" type="text" autocomplete="off" value="${escapeHtml(valor)}"
                 class="w-full min-h-[48px] px-4 rounded-2xl superficie text-base focus:outline-none
                        focus:ring-2 focus:ring-blue-500 mb-4" />
          <div class="grid grid-cols-2 gap-2">
            <button type="button" data-nao class="min-h-[48px] rounded-2xl font-semibold superficie">Cancelar</button>
            <button type="submit" class="min-h-[48px] rounded-2xl font-semibold text-white bg-blue-600">
              ${escapeHtml(textoOk)}</button>
          </div>
        </form>`,
      aoFechar: () => resolver(resposta)
    });
    const campo = folha.corpo.querySelector("input");
    setTimeout(() => {
      campo.focus();
      const ponto = selecionarSemExtensao ? campo.value.lastIndexOf(".") : -1;
      campo.setSelectionRange(0, ponto > 0 ? ponto : campo.value.length);
    }, 220);
    folha.corpo.querySelector("[data-nao]").addEventListener("click", () => folha.fechar());
    folha.corpo.querySelector("[data-form]").addEventListener("submit", (e) => {
      e.preventDefault();
      const texto = campo.value.trim();
      if (!texto) {
        campo.focus();
        return;
      }
      resposta = texto;
      folha.fechar();
    });
  });
}

/**
 * Menu de ações (lista de botões grandes).
 * @param {{ titulo: string, itens: Array<{ icone: string, rotulo: string, perigo?: boolean, acao: () => any }> }} opcoes
 */
export function menuAcoes({ titulo, itens }) {
  const lista = document.createElement("div");
  lista.className = "flex flex-col gap-1";
  const folha = abrirFolha({ titulo, corpo: lista });
  itens.forEach((item) => {
    const botao = document.createElement("button");
    botao.type = "button";
    botao.className = "flex items-center gap-3 min-h-[52px] px-3 rounded-2xl text-left font-medium " +
      "hover:bg-slate-100 dark:hover:bg-slate-800 active:scale-[0.99] transition " +
      (item.perigo ? "text-rose-600" : "");
    botao.innerHTML = `<i data-lucide="${item.icone}" class="w-5 h-5 shrink-0"></i>
      <span>${escapeHtml(item.rotulo)}</span>`;
    botao.addEventListener("click", () => {
      folha.fechar();
      // Espera a folha sair antes de abrir outra (evita duas animações ao mesmo tempo)
      setTimeout(() => item.acao(), 210);
    });
    lista.appendChild(botao);
  });
  desenharIcones(lista);
  return folha;
}
