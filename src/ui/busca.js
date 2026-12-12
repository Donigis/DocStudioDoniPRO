// Barra de busca do leitor: maiúsculas/minúsculas, palavra inteira; acentos são ignorados.
// No texto comum busca enquanto digita; em PDF e EPUB (que varrem o livro inteiro) busca ao tocar Enter.
import { empilharVoltar } from "../core/plataforma.js";
import { desenharIcones } from "../core/icones.js";
import { debounce } from "../core/util.js";

/**
 * @param {{ barra: HTMLElement, leitor: object, aoAbrir?: () => void }} opcoes
 *   barra = elemento onde a busca é montada (fica escondido até abrir)
 */
export function criarBusca({ barra, leitor }) {
  const aoVivo = leitor.tipo === "fluxo";
  let aberta = false;
  let tirarVoltar = () => {};
  const opcoes = { maiusculas: false, palavraInteira: false, ignorarAcentos: true };

  barra.innerHTML = `
    <form class="max-w-4xl mx-auto px-2 pb-2 flex items-center gap-1" data-form>
      <input type="search" data-campo enterkeyhint="search" autocomplete="off" placeholder="Buscar no documento..."
             class="flex-1 min-w-0 min-h-[44px] px-3 rounded-xl superficie text-base focus:outline-none
                    focus:ring-2 focus:ring-blue-500" />
      <button type="button" data-opcao="maiusculas" aria-pressed="false" title="Diferenciar maiúsculas"
              aria-label="Diferenciar maiúsculas e minúsculas" class="botao-alternar toque rounded-xl">
        <i data-lucide="case-sensitive" class="w-5 h-5"></i></button>
      <button type="button" data-opcao="palavraInteira" aria-pressed="false" title="Palavra inteira"
              aria-label="Só palavra inteira" class="botao-alternar toque rounded-xl">
        <i data-lucide="whole-word" class="w-5 h-5"></i></button>
      <span data-contador class="text-xs font-semibold texto-suave min-w-[52px] text-center tabular-nums">0/0</span>
      <button type="button" data-anterior aria-label="Resultado anterior" class="toque rounded-xl">
        <i data-lucide="chevron-up" class="w-5 h-5"></i></button>
      <button type="button" data-proximo aria-label="Próximo resultado" class="toque rounded-xl">
        <i data-lucide="chevron-down" class="w-5 h-5"></i></button>
      <button type="button" data-fechar aria-label="Fechar busca" class="toque rounded-xl texto-suave">
        <i data-lucide="x" class="w-5 h-5"></i></button>
    </form>`;
  desenharIcones(barra);
  const campo = barra.querySelector("[data-campo]");
  const contador = barra.querySelector("[data-contador]");
  let ultimoTermo = "";
  let buscando = false;

  function mostrarResultado(r) {
    if (!r || !r.total) {
      contador.textContent = campo.value.trim() ? "0" : "0/0";
      return;
    }
    const pagina = r.pagina ? ` p.${r.pagina}` : "";
    contador.textContent = `${r.indice + 1}/${r.total}${r.limite ? "+" : ""}${pagina}`;
  }

  async function executar() {
    const termo = campo.value;
    const chave = `${termo}|${opcoes.maiusculas}|${opcoes.palavraInteira}`;
    if (chave === ultimoTermo) return;
    ultimoTermo = chave;
    if (!termo.trim()) {
      leitor.limparBusca();
      mostrarResultado(null);
      return;
    }
    buscando = true;
    contador.textContent = "...";
    try {
      const r = await leitor.buscar(termo, opcoes);
      if (r.cancelada) return;
      mostrarResultado(r.total ? { ...leitor.resultadoAtual(), limite: r.limite } : null);
    } finally {
      buscando = false;
    }
  }

  const executarDepois = debounce(executar, 350);

  campo.addEventListener("input", () => {
    if (aoVivo) executarDepois();
    else if (!campo.value.trim()) executar();
  });
  barra.querySelector("[data-form]").addEventListener("submit", async (e) => {
    e.preventDefault();
    const chave = `${campo.value}|${opcoes.maiusculas}|${opcoes.palavraInteira}`;
    if (chave === ultimoTermo && !buscando) {
      mostrarResultado(await leitor.irParaResultado(leitor.resultadoAtual().indice + 1));
    } else {
      executarDepois.cancelar();
      await executar();
    }
    campo.blur(); // esconde o teclado para ver o resultado
  });
  barra.querySelectorAll("[data-opcao]").forEach((botao) => {
    botao.addEventListener("click", () => {
      const nome = botao.dataset.opcao;
      opcoes[nome] = !opcoes[nome];
      botao.setAttribute("aria-pressed", String(opcoes[nome]));
      if (campo.value.trim()) executar();
    });
  });
  barra.querySelector("[data-proximo]").addEventListener("click", async () => {
    mostrarResultado(await leitor.irParaResultado(leitor.resultadoAtual().indice + 1));
  });
  barra.querySelector("[data-anterior]").addEventListener("click", async () => {
    mostrarResultado(await leitor.irParaResultado(leitor.resultadoAtual().indice - 1));
  });
  barra.querySelector("[data-fechar]").addEventListener("click", () => controle.fechar());

  const controle = {
    /** @param {string} [termo]  já busca este termo (ex.: "Buscar" no menu do texto selecionado) */
    abrir(termo) {
      if (!aberta) {
        aberta = true;
        barra.hidden = false;
        tirarVoltar = empilharVoltar(() => controle.fechar(true));
      }
      if (typeof termo === "string" && termo.trim()) {
        campo.value = termo.trim().slice(0, 120);
        executarDepois.cancelar();
        executar();
        return;
      }
      setTimeout(() => campo.focus(), 50);
    },
    fechar(peloVoltar = false) {
      if (!aberta) return;
      aberta = false;
      if (!peloVoltar) tirarVoltar();
      tirarVoltar = () => {};
      barra.hidden = true;
      executarDepois.cancelar();
      leitor.limparBusca();
      campo.value = "";
      ultimoTermo = "";
      mostrarResultado(null);
    },
    aberta: () => aberta
  };
  return controle;
}
