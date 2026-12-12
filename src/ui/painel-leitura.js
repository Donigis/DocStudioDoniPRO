// Painel "Aa": tema, brilho, luz quente e (quando o leitor permite) tipografia e modo de leitura.
// Usado na biblioteca (só a parte visual) e dentro do documento (tudo).
import { TEMAS, aplicarTema, temaAtual, obterVisual, definirBrilho, definirLuzQuente } from "../core/tema.js";
import {
  FONTES, LIMITES, configLeitura, mudarConfigLeitura, restaurarPadraoLeitura
} from "../core/config-leitura.js";
import { escapeHtml } from "../core/util.js";
import { desenharIcones } from "../core/icones.js";
import { abrirFolha } from "./modais.js";

function deslizante({ id, rotulo, min, max, passo, valor, unidade = "" }) {
  return `
    <label class="block mb-3">
      <span class="flex justify-between text-xs font-semibold texto-suave mb-0.5">
        <span>${escapeHtml(rotulo)}</span><span data-valor="${id}">${valor}${unidade}</span></span>
      <input type="range" data-campo="${id}" min="${min}" max="${max}" step="${passo}" value="${valor}"
             class="w-full h-8 accent-blue-600" />
    </label>`;
}

function grupoBotoes(campo, opcoes, atual) {
  return `
    <div class="grid gap-1 p-1 rounded-2xl superficie mb-3" style="grid-template-columns: repeat(${opcoes.length}, 1fr)">
      ${opcoes.map((o) => `
        <button type="button" data-escolha="${campo}" data-valor="${o.valor}" aria-pressed="${o.valor === atual}"
                class="botao-alternar min-h-[44px] rounded-xl text-sm font-semibold inline-flex items-center
                       justify-center gap-1.5" ${o.estilo ? `style="${o.estilo}"` : ""}>
          ${o.icone ? `<i data-lucide="${o.icone}" class="w-4 h-4"></i>` : ""}${escapeHtml(o.rotulo)}
        </button>`).join("")}
    </div>`;
}

/**
 * @param {{ tipografia?: boolean, paginado?: boolean } | null} recursos  null = só tema/brilho (biblioteca)
 */
export function abrirPainelLeitura(recursos = null) {
  const visual = obterVisual();
  const cfg = configLeitura();
  const corpo = document.createElement("div");
  let html = `
    <p class="text-xs font-semibold texto-suave mb-2">Tema</p>
    <div class="grid grid-cols-5 gap-2 mb-4" data-temas>
      ${TEMAS.map((t) => `
        <button type="button" data-escolher-tema="${t.id}" aria-label="${escapeHtml(t.nome)}" aria-pressed="${t.id === temaAtual()}"
                class="flex flex-col items-center gap-1 text-[11px] font-medium">
          <span class="amostra-tema w-12 h-12 rounded-2xl border-2 flex items-center justify-center text-base font-bold"
                style="background:${t.amostra}; color:${t.tinta}; border-color:${t.id === temaAtual() ? "#3b82f6" : "#cbd5e1"}">Aa</span>
          <span class="truncate w-full text-center">${escapeHtml(t.nome)}</span>
        </button>`).join("")}
    </div>`;

  if (recursos && recursos.paginado) {
    html += `<p class="text-xs font-semibold texto-suave mb-1.5">Modo de leitura</p>` + grupoBotoes("modo", [
      { valor: "rolagem", rotulo: "Rolagem", icone: "scroll-text" },
      { valor: "paginado", rotulo: "Páginas", icone: "book-open" }
    ], cfg.modo);
  }

  if (recursos && recursos.tipografia) {
    html += `<p class="text-xs font-semibold texto-suave mb-1.5">Fonte</p>` + grupoBotoes("fonte",
      Object.entries(FONTES).map(([valor, f]) => ({
        valor, rotulo: valor === "dislexia" ? "Dislexia" : f.nome, estilo: `font-family:${f.css.replace(/"/g, "'")}`
      })), cfg.fonte);
    html += `
      <div class="flex items-center gap-2 mb-3">
        <button type="button" data-passo="tamanho" data-delta="-1" aria-label="Diminuir letra"
                class="toque rounded-xl superficie text-sm font-bold">A−</button>
        <div class="flex-1">${deslizante({
          id: "tamanho", rotulo: "Tamanho da letra", min: LIMITES.tamanho[0], max: LIMITES.tamanho[1], passo: 1,
          valor: cfg.tamanho, unidade: " px"
        })}</div>
        <button type="button" data-passo="tamanho" data-delta="1" aria-label="Aumentar letra"
                class="toque rounded-xl superficie text-lg font-bold">A+</button>
      </div>
      ${deslizante({ id: "linha", rotulo: "Espaço entre linhas", min: LIMITES.linha[0], max: LIMITES.linha[1], passo: 0.05, valor: cfg.linha })}
      ${deslizante({ id: "letras", rotulo: "Espaço entre letras", min: LIMITES.letras[0], max: LIMITES.letras[1], passo: 0.1, valor: cfg.letras, unidade: " px" })}
      ${deslizante({ id: "margem", rotulo: "Margens", min: LIMITES.margem[0], max: LIMITES.margem[1], passo: 2, valor: cfg.margem, unidade: " px" })}
      <p class="text-xs font-semibold texto-suave mb-1.5">Alinhamento</p>
      ${grupoBotoes("alinhamento", [
        { valor: "left", rotulo: "Esquerda", icone: "align-left" },
        { valor: "justify", rotulo: "Justificado", icone: "align-justify" }
      ], cfg.alinhamento)}
      <label class="flex items-center justify-between min-h-[44px] mb-2">
        <span class="text-sm">Hifenização automática (quebra palavras no fim da linha)</span>
        <input type="checkbox" data-marcar="hifenizar" ${cfg.hifenizar ? "checked" : ""} class="w-5 h-5 accent-blue-600" />
      </label>`;
  }

  html += `
    <div class="pt-3 mt-1 border-t" style="border-color: var(--cor-borda)">
      ${deslizante({ id: "brilho", rotulo: "Brilho", min: 30, max: 100, passo: 1, valor: visual.brilho, unidade: "%" })}
      ${deslizante({ id: "luzQuente", rotulo: "Luz quente (filtro de luz azul)", min: 0, max: 100, passo: 1, valor: visual.luzQuente, unidade: "%" })}
    </div>`;
  if (recursos && recursos.tipografia) {
    html += `<button type="button" data-restaurar class="w-full min-h-[48px] rounded-2xl superficie font-semibold text-sm mt-2">
      Voltar ao padrão</button>`;
  }
  corpo.innerHTML = html;
  const folha = abrirFolha({ titulo: recursos ? "Aparência e leitura" : "Aparência", corpo });
  desenharIcones(corpo);

  corpo.addEventListener("click", (e) => {
    const tema = e.target.closest("[data-escolher-tema]");
    if (tema) {
      aplicarTema(tema.dataset.escolherTema);
      corpo.querySelectorAll("[data-escolher-tema]").forEach((b) => {
        const ativo = b.dataset.escolherTema === tema.dataset.escolherTema;
        b.setAttribute("aria-pressed", String(ativo));
        b.querySelector(".amostra-tema").style.borderColor = ativo ? "#3b82f6" : "#cbd5e1";
      });
      return;
    }
    const escolha = e.target.closest("[data-escolha]");
    if (escolha) {
      mudarConfigLeitura({ [escolha.dataset.escolha]: escolha.dataset.valor });
      corpo.querySelectorAll(`[data-escolha="${escolha.dataset.escolha}"]`).forEach((b) => {
        b.setAttribute("aria-pressed", String(b === escolha));
      });
      return;
    }
    const passo = e.target.closest("[data-passo]");
    if (passo) {
      const campo = passo.dataset.passo;
      const novo = configLeitura()[campo] + Number(passo.dataset.delta);
      mudarConfigLeitura({ [campo]: novo });
      const valor = configLeitura()[campo];
      corpo.querySelector(`[data-campo="${campo}"]`).value = valor;
      corpo.querySelector(`[data-valor="${campo}"]`).textContent = `${valor} px`;
      return;
    }
    if (e.target.closest("[data-restaurar]")) {
      restaurarPadraoLeitura();
      folha.fechar();
      setTimeout(() => abrirPainelLeitura(recursos), 230);
    }
  });

  corpo.addEventListener("input", (e) => {
    const campo = e.target.dataset.campo;
    if (!campo) return;
    const valor = Number(e.target.value);
    const unidade = { tamanho: " px", letras: " px", margem: " px", brilho: "%", luzQuente: "%" }[campo] || "";
    corpo.querySelector(`[data-valor="${campo}"]`).textContent = `${valor}${unidade}`;
    if (campo === "brilho") definirBrilho(valor);
    else if (campo === "luzQuente") definirLuzQuente(valor);
    else mudarConfigLeitura({ [campo]: valor });
  });

  corpo.addEventListener("change", (e) => {
    if (e.target.dataset.marcar) mudarConfigLeitura({ [e.target.dataset.marcar]: e.target.checked });
  });
  return folha;
}
