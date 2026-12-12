// Preferências de leitura (tipografia e modo), iguais para todos os documentos.
// Ficam no banco (config "leitura"); a mudança avisa os leitores pelo evento "leitura:config".
import { lerConfig, gravarConfig } from "../storage/banco.js";
import { emitir } from "./estado.js";
import { debounce } from "./util.js";

export const FONTES = {
  sans: { nome: "Sans", css: "Inter, system-ui, sans-serif" },
  serif: { nome: "Serif", css: "Merriweather, Georgia, serif" },
  mono: { nome: "Mono", css: "\"JetBrains Mono\", ui-monospace, monospace" },
  dislexia: { nome: "OpenDyslexic", css: "OpenDyslexic, sans-serif" }
};

export const PADRAO_LEITURA = {
  fonte: "serif",
  tamanho: 19, // px
  linha: 1.6, // altura da linha
  letras: 0, // espaçamento entre letras em px
  margem: 20, // px de cada lado
  alinhamento: "justify", // "justify" | "left"
  hifenizar: true,
  modo: "rolagem", // "rolagem" | "paginado"
  velocidadeAuto: 40, // px por segundo na leitura automática
  palavrasPorMinuto: 230
};

export const LIMITES = {
  tamanho: [12, 36],
  linha: [1.1, 2.4],
  letras: [-1, 4],
  margem: [0, 64],
  velocidadeAuto: [5, 300]
};

let atual = { ...PADRAO_LEITURA };
let carregada = false;

const gravarDepois = debounce(() => gravarConfig("leitura", atual), 400);

export async function carregarConfigLeitura() {
  if (carregada) return { ...atual };
  const salvo = await lerConfig("leitura", null);
  atual = { ...PADRAO_LEITURA, ...(salvo || {}) };
  carregada = true;
  return { ...atual };
}

export function configLeitura() {
  return { ...atual };
}

/** Muda uma ou mais opções, grava (com atraso) e avisa os leitores. */
export function mudarConfigLeitura(parcial) {
  const novo = { ...atual, ...parcial };
  for (const [chave, [min, max]] of Object.entries(LIMITES)) {
    novo[chave] = Math.min(max, Math.max(min, Number(novo[chave])));
  }
  if (!FONTES[novo.fonte]) novo.fonte = PADRAO_LEITURA.fonte;
  atual = novo;
  gravarDepois();
  emitir("leitura:config", { ...atual, mudou: Object.keys(parcial) });
}

export function restaurarPadraoLeitura() {
  mudarConfigLeitura({ ...PADRAO_LEITURA });
}
