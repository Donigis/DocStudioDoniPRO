// Menu flutuante que aparece ao selecionar texto: 4 cores de destaque, nota, copiar e buscar o termo.
// Fica embaixo da seleção (no Android a barra nativa "Copiar / Compartilhar" aparece em cima).
import { CORES_DESTAQUE } from "../readers/ancoras.js";
import { desenharIcones } from "../core/icones.js";

/**
 * @param {{ aoAcao: (acao: "cor"|"nota"|"copiar"|"buscar", info: object, valor?: string) => void }} opcoes
 */
export function criarMenuSelecao({ aoAcao }) {
  const el = document.createElement("div");
  el.id = "menu-selecao";
  el.className = "superficie rounded-2xl shadow-2xl flex items-center gap-0.5 px-1 py-1";
  el.setAttribute("role", "toolbar");
  el.setAttribute("aria-label", "Ações do texto selecionado");
  el.hidden = true;
  el.innerHTML = `
    ${Object.entries(CORES_DESTAQUE).map(([id, c]) => `
      <button type="button" data-cor="${id}" aria-label="Destacar em ${c.nome.toLowerCase()}" title="${c.nome}"
              class="toque rounded-xl">
        <span class="w-6 h-6 rounded-full border-2 border-white/70 shadow" style="background:${c.ponto}"></span>
      </button>`).join("")}
    <span class="w-px h-7 mx-0.5" style="background: var(--cor-borda)"></span>
    <button type="button" data-acao="nota" aria-label="Destacar com nota" title="Nota" class="toque rounded-xl">
      <i data-lucide="sticky-note" class="w-5 h-5"></i></button>
    <button type="button" data-acao="copiar" aria-label="Copiar" title="Copiar" class="toque rounded-xl">
      <i data-lucide="copy" class="w-5 h-5"></i></button>
    <button type="button" data-acao="buscar" aria-label="Buscar este termo no documento" title="Buscar"
            class="toque rounded-xl"><i data-lucide="search" class="w-5 h-5"></i></button>`;
  document.body.appendChild(el);
  desenharIcones(el);

  let info = null;
  let tocandoAte = 0;

  // Tocar no menu não pode apagar a seleção antes do clique chegar (no computador o mousedown apaga)
  el.addEventListener("pointerdown", (e) => {
    tocandoAte = Date.now() + 700;
    e.preventDefault();
  });
  el.addEventListener("click", (e) => {
    const botao = e.target.closest("button");
    if (!botao || !info) return;
    const atual = info;
    controle.esconder(true);
    if (botao.dataset.cor) aoAcao("cor", atual, botao.dataset.cor);
    else aoAcao(botao.dataset.acao, atual);
  });

  /** Linha de baixo que o menu não pode cobrir: o player de voz, a barra de baixo ou o fim da tela. */
  function limiteDeBaixo() {
    let limite = window.innerHeight - 12;
    for (const seletor of ["#player-voz", "#controle-auto", "#workspace:not(.barras-ocultas) .barra-rodape"]) {
      const alvo = document.querySelector(seletor);
      if (alvo) limite = Math.min(limite, alvo.getBoundingClientRect().top - 8);
    }
    return limite;
  }

  function posicionar(r) {
    const largura = el.offsetWidth || 320;
    const altura = el.offsetHeight || 52;
    const baixo = limiteDeBaixo();
    const alto = 64; // abaixo da barra de cima
    let topo = r.bottom + 14;
    if (topo + altura > baixo) topo = r.top - altura - 14; // não cabe embaixo: vai para cima da seleção
    if (topo < alto) topo = Math.max(alto, Math.min(baixo - altura, r.bottom + 14)); // seleção enorme: fica no meio
    topo = Math.max(alto, Math.min(baixo - altura, topo));
    const esquerda = Math.max(8, Math.min(window.innerWidth - largura - 8, r.left + r.width / 2 - largura / 2));
    el.style.top = `${Math.round(topo)}px`;
    el.style.left = `${Math.round(esquerda)}px`;
  }

  const controle = {
    /** @param {{ texto: string, ancora: object, retangulo: DOMRect }} novo */
    mostrar(novo) {
      info = novo;
      el.hidden = false;
      posicionar(novo.retangulo);
    },
    /** @param {boolean} forcar  false = a seleção sumiu (ignora se a pessoa está tocando no menu) */
    esconder(forcar = false) {
      if (!forcar && Date.now() < tocandoAte) return;
      info = null;
      el.hidden = true;
    },
    aberto: () => !el.hidden,
    destruir() {
      el.remove();
    }
  };
  return controle;
}
