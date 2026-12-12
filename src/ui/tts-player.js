// Player flutuante da leitura em voz alta: anterior / tocar-pausar / próximo, velocidade, voz e tom.
// Lê parágrafo por parágrafo e pinta o parágrafo que está sendo lido (o leitor cuida de mostrar na tela).
import {
  carregarConfigVoz, configVoz, mudarConfigVoz, listarVozes, vozEscolhida, falar, parar,
  abrirInstalacaoDeVozes, temVozEmPortugues, LIMITES_VOZ
} from "../tts/voz.js";
import { dividirParaVoz } from "../readers/ancoras.js";
import { empilharVoltar, ehNativo } from "../core/plataforma.js";
import { desenharIcones } from "../core/icones.js";
import { escapeHtml } from "../core/util.js";
import { abrirFolha } from "./modais.js";
import { mostrarToast } from "./toast.js";

/**
 * @param {{ raiz: HTMLElement, leitor: object, aoAbrir?: () => void }} opcoes
 */
export function criarPlayerVoz({ raiz, leitor, aoAbrir }) {
  let el = null;
  let paragrafos = [];
  let indice = 0;
  let tocando = false;
  let rodada = 0; // cada play/pausa/pulo começa uma rodada nova; a antiga para sozinha
  let tirarVoltar = () => {};

  function atualizarTela() {
    if (!el) return;
    const botao = el.querySelector("[data-play]");
    botao.innerHTML = `<i data-lucide="${tocando ? "pause" : "play"}" class="w-6 h-6"></i>`;
    botao.setAttribute("aria-label", tocando ? "Pausar" : "Ler em voz alta");
    el.querySelector("[data-velocidade]").textContent = `${configVoz().velocidade.toFixed(1).replace(".", ",")}x`;
    el.querySelector("[data-posicao]").textContent = paragrafos.length
      ? `Parágrafo ${Math.min(indice + 1, paragrafos.length)} de ${paragrafos.length}`
      : "";
    desenharIcones(el);
  }

  async function ler(minhaRodada) {
    while (tocando && minhaRodada === rodada) {
      if (indice >= paragrafos.length) {
        // Fim da página/capítulo: passa para o próximo trecho
        if (await leitor.proximoTrechoVoz()) {
          if (minhaRodada !== rodada) return;
          paragrafos = await leitor.paragrafosVoz();
          indice = 0;
          continue;
        }
        pausar();
        await leitor.destacarVoz(-1);
        mostrarToast("Fim do documento", "info");
        return;
      }
      atualizarTela();
      await leitor.destacarVoz(indice);
      if (minhaRodada !== rodada) return;
      for (const pedaco of dividirParaVoz(paragrafos[indice], 400)) {
        const r = await falar(pedaco);
        if (minhaRodada !== rodada) return;
        if (r === "erro") {
          pausar();
          mostrarToast("A voz do aparelho não respondeu. Veja as vozes instaladas em ⚙.", "erro", 4500);
          return;
        }
      }
      indice += 1;
    }
  }

  function tocar() {
    if (!paragrafos.length) {
      mostrarToast("Não há texto para ler aqui", "aviso");
      return;
    }
    tocando = true;
    rodada += 1;
    atualizarTela();
    ler(rodada);
  }

  function pausar() {
    tocando = false;
    rodada += 1;
    parar();
    atualizarTela();
  }

  /** Recomeça o parágrafo atual (depois de pular ou de mudar a velocidade). */
  async function recomecar() {
    rodada += 1;
    await parar();
    if (tocando) ler(rodada);
    else {
      await leitor.destacarVoz(indice);
      atualizarTela();
    }
  }

  async function proximo() {
    if (indice < paragrafos.length - 1) indice += 1;
    else if (await leitor.proximoTrechoVoz()) {
      paragrafos = await leitor.paragrafosVoz();
      indice = 0;
    } else return;
    recomecar();
  }

  async function anterior() {
    if (indice > 0) indice -= 1;
    else if (await leitor.trechoAnteriorVoz()) {
      paragrafos = await leitor.paragrafosVoz();
      indice = Math.max(0, paragrafos.length - 1);
    } else return;
    recomecar();
  }

  async function abrirAjustes() {
    const lista = await listarVozes();
    const atual = await vozEscolhida();
    const cfg = configVoz();
    const corpo = document.createElement("div");
    corpo.innerHTML = `
      <label class="block mb-3">
        <span class="flex justify-between text-xs font-semibold texto-suave mb-0.5">
          <span>Velocidade</span><span data-valor="velocidade">${cfg.velocidade.toFixed(1)}x</span></span>
        <input type="range" data-campo="velocidade" min="${LIMITES_VOZ.velocidade[0]}" max="${LIMITES_VOZ.velocidade[1]}"
               step="0.1" value="${cfg.velocidade}" class="w-full h-8 accent-blue-600" />
      </label>
      <label class="block mb-3">
        <span class="flex justify-between text-xs font-semibold texto-suave mb-0.5">
          <span>Tom da voz</span><span data-valor="tom">${cfg.tom.toFixed(1)}</span></span>
        <input type="range" data-campo="tom" min="${LIMITES_VOZ.tom[0]}" max="${LIMITES_VOZ.tom[1]}" step="0.1"
               value="${cfg.tom}" class="w-full h-8 accent-blue-600" />
      </label>
      <label class="block mb-3">
        <span class="block text-xs font-semibold texto-suave mb-1">Voz</span>
        <select data-voz class="w-full min-h-[48px] px-3 rounded-2xl superficie text-base">
          ${lista.length ? lista.map((v) => `
            <option value="${escapeHtml(v.nome)}" ${atual && atual.nome === v.nome ? "selected" : ""}>
              ${escapeHtml(v.nome)} (${escapeHtml(v.lang)})${v.local ? "" : " • online"}</option>`).join("")
            : '<option value="">Voz padrão do aparelho</option>'}
        </select>
      </label>
      ${temVozEmPortugues() ? "" : `<p class="text-sm mb-3 p-3 rounded-2xl bg-amber-100 text-amber-900">
        Não achei voz em português neste aparelho. ${ehNativo
          ? "Toque em \"Instalar vozes\" e baixe \"Português (Brasil)\" no motor de voz do Android."
          : "O navegador vai usar a voz que tiver."}</p>`}
      <div class="grid ${ehNativo ? "grid-cols-2" : "grid-cols-1"} gap-2">
        <button type="button" data-testar class="min-h-[48px] rounded-2xl superficie font-semibold text-sm">Testar voz</button>
        ${ehNativo ? '<button type="button" data-instalar class="min-h-[48px] rounded-2xl superficie font-semibold text-sm">Instalar vozes</button>' : ""}
      </div>`;
    abrirFolha({ titulo: "Leitura em voz alta", corpo, aoFechar: () => recomecar() });
    corpo.addEventListener("input", async (e) => {
      const campo = e.target.dataset.campo;
      if (!campo) return;
      const valor = Number(e.target.value);
      corpo.querySelector(`[data-valor="${campo}"]`).textContent = campo === "velocidade" ? `${valor.toFixed(1)}x` : valor.toFixed(1);
      await mudarConfigVoz({ [campo]: valor });
      atualizarTela();
    });
    corpo.querySelector("[data-voz]").addEventListener("change", async (e) => {
      await mudarConfigVoz({ vozNome: e.target.value || null });
    });
    corpo.querySelector("[data-testar]").addEventListener("click", async () => {
      rodada += 1;
      await parar();
      falar("Olá! Esta é a voz que vai ler os seus documentos.");
    });
    const instalar = corpo.querySelector("[data-instalar]");
    if (instalar) {
      instalar.addEventListener("click", async () => {
        if (!(await abrirInstalacaoDeVozes())) mostrarToast("Não deu para abrir as configurações de voz", "erro");
      });
    }
  }

  const controle = {
    async abrir() {
      if (el) {
        if (!tocando) tocar();
        return;
      }
      if (aoAbrir) aoAbrir();
      await carregarConfigVoz();
      el = document.createElement("div");
      el.id = "player-voz";
      el.className = "superficie rounded-3xl shadow-xl px-2 pt-1 pb-1.5";
      el.innerHTML = `
        <p data-posicao class="text-[11px] texto-suave text-center tabular-nums h-4"></p>
        <div class="flex items-center gap-0.5">
          <button type="button" data-anterior aria-label="Parágrafo anterior" class="toque rounded-full">
            <i data-lucide="skip-back" class="w-5 h-5"></i></button>
          <button type="button" data-play class="toque rounded-full bg-blue-600 text-white w-12 h-12"></button>
          <button type="button" data-proximo aria-label="Próximo parágrafo" class="toque rounded-full">
            <i data-lucide="skip-forward" class="w-5 h-5"></i></button>
          <button type="button" data-velocidade aria-label="Velocidade e voz"
                  class="toque rounded-full text-sm font-bold tabular-nums min-w-[52px]"></button>
          <button type="button" data-ajustes aria-label="Voz, velocidade e tom" class="toque rounded-full">
            <i data-lucide="settings-2" class="w-5 h-5"></i></button>
          <button type="button" data-fechar aria-label="Parar a leitura em voz alta" class="toque rounded-full texto-suave">
            <i data-lucide="x" class="w-5 h-5"></i></button>
        </div>`;
      raiz.appendChild(el);
      el.querySelector("[data-play]").addEventListener("click", () => (tocando ? pausar() : tocar()));
      el.querySelector("[data-proximo]").addEventListener("click", proximo);
      el.querySelector("[data-anterior]").addEventListener("click", anterior);
      el.querySelector("[data-velocidade]").addEventListener("click", abrirAjustes);
      el.querySelector("[data-ajustes]").addEventListener("click", abrirAjustes);
      el.querySelector("[data-fechar]").addEventListener("click", () => controle.fechar());
      tirarVoltar = empilharVoltar(() => controle.fechar(true));

      indice = await leitor.inicioVoz();
      paragrafos = await leitor.paragrafosVoz();
      atualizarTela();
      await listarVozes();
      tocar();
    },
    fechar(peloVoltar = false) {
      if (!el) return;
      pausar();
      leitor.destacarVoz(-1);
      if (!peloVoltar) tirarVoltar();
      tirarVoltar = () => {};
      el.remove();
      el = null;
    },
    pausar,
    aberto: () => Boolean(el)
  };
  return controle;
}
