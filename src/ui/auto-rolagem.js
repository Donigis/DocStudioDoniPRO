// Leitura automática (teleprompter): o texto anda sozinho na velocidade escolhida.
// No modo páginas, vira a página quando o tempo de "uma tela" passa.
import { configLeitura, mudarConfigLeitura, LIMITES } from "../core/config-leitura.js";
import { empilharVoltar } from "../core/plataforma.js";
import { desenharIcones } from "../core/icones.js";

/**
 * @param {{ raiz: HTMLElement, leitor: object, aoFim?: () => void }} opcoes
 */
export function criarAutoRolagem({ raiz, leitor }) {
  let el = null;
  let quadro = 0;
  let ultimo = 0;
  let rodando = false;
  let tirarVoltar = () => {};

  function velocidade() {
    return configLeitura().velocidadeAuto;
  }

  function atualizarRotulos() {
    if (!el) return;
    el.querySelector("[data-velocidade]").textContent = `${velocidade()} px/s`;
    el.querySelector("[data-play]").innerHTML = rodando
      ? '<i data-lucide="pause" class="w-5 h-5"></i>'
      : '<i data-lucide="play" class="w-5 h-5"></i>';
    el.querySelector("[data-play]").setAttribute("aria-label", rodando ? "Pausar" : "Continuar");
    desenharIcones(el);
  }

  function passo(agora) {
    if (!rodando) return;
    const dt = Math.min(0.1, (agora - ultimo) / 1000);
    ultimo = agora;
    const continua = leitor.avancarAuto(velocidade() * dt);
    if (continua === false) {
      pausar();
      return;
    }
    quadro = requestAnimationFrame(passo);
  }

  function tocar() {
    if (rodando) return;
    rodando = true;
    ultimo = performance.now();
    quadro = requestAnimationFrame(passo);
    atualizarRotulos();
  }

  function pausar() {
    rodando = false;
    cancelAnimationFrame(quadro);
    atualizarRotulos();
  }

  function mudarVelocidade(fator) {
    const [min, max] = LIMITES.velocidadeAuto;
    const atual = velocidade();
    const nova = Math.round(Math.max(min, Math.min(max, fator > 1 ? Math.max(atual + 5, atual * fator) : Math.min(atual - 5, atual * fator))));
    mudarConfigLeitura({ velocidadeAuto: nova });
    atualizarRotulos();
  }

  const controle = {
    abrir() {
      if (el) return tocar();
      el = document.createElement("div");
      el.id = "controle-auto";
      el.className = "superficie rounded-full shadow-xl flex items-center gap-1 px-2 py-1";
      el.innerHTML = `
        <button type="button" data-menos aria-label="Mais devagar" class="toque rounded-full"><i data-lucide="minus" class="w-5 h-5"></i></button>
        <span data-velocidade class="text-xs font-semibold tabular-nums min-w-[64px] text-center"></span>
        <button type="button" data-mais aria-label="Mais rápido" class="toque rounded-full"><i data-lucide="plus" class="w-5 h-5"></i></button>
        <button type="button" data-play class="toque rounded-full bg-blue-600 text-white"></button>
        <button type="button" data-fechar aria-label="Parar leitura automática" class="toque rounded-full texto-suave">
          <i data-lucide="x" class="w-5 h-5"></i></button>`;
      raiz.appendChild(el);
      el.querySelector("[data-menos]").addEventListener("click", () => mudarVelocidade(0.8));
      el.querySelector("[data-mais]").addEventListener("click", () => mudarVelocidade(1.25));
      el.querySelector("[data-play]").addEventListener("click", () => (rodando ? pausar() : tocar()));
      el.querySelector("[data-fechar]").addEventListener("click", () => controle.fechar());
      tirarVoltar = empilharVoltar(() => controle.fechar(true));
      tocar();
    },
    fechar(peloVoltar = false) {
      pausar();
      if (!peloVoltar) tirarVoltar();
      tirarVoltar = () => {};
      if (el) el.remove();
      el = null;
    },
    pausar,
    ativa: () => Boolean(el)
  };
  return controle;
}
