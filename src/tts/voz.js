// Motor de voz: usa o plugin @capacitor-community/text-to-speech (no Android, o motor de voz do sistema;
// no navegador, o speechSynthesis). Funciona sem internet se a voz estiver instalada no aparelho.
import { TextToSpeech } from "@capacitor-community/text-to-speech";
import { lerConfig, gravarConfig } from "../storage/banco.js";
import { ehNativo } from "../core/plataforma.js";

export const PADRAO_VOZ = { velocidade: 1, tom: 1, vozNome: null };
export const LIMITES_VOZ = { velocidade: [0.5, 2.5], tom: [0.5, 2] };

let config = { ...PADRAO_VOZ };
let vozes = null; // [{ indice, nome, lang, local }]
let cancelarAtual = null;

export async function carregarConfigVoz() {
  config = { ...PADRAO_VOZ, ...((await lerConfig("voz", null)) || {}) };
  return config;
}

export function configVoz() {
  return { ...config };
}

export async function mudarConfigVoz(parcial) {
  config = { ...config, ...parcial };
  config.velocidade = Math.max(LIMITES_VOZ.velocidade[0], Math.min(LIMITES_VOZ.velocidade[1], Number(config.velocidade) || 1));
  config.tom = Math.max(LIMITES_VOZ.tom[0], Math.min(LIMITES_VOZ.tom[1], Number(config.tom) || 1));
  await gravarConfig("voz", config);
  return config;
}

function ehPortugues(lang) {
  return /^pt([-_]|$)/i.test(String(lang || ""));
}

function ehBrasil(lang) {
  return /^pt[-_]br$/i.test(String(lang || ""));
}

/** Lista das vozes do aparelho: português do Brasil primeiro, depois português, depois o resto. */
export async function listarVozes() {
  if (vozes) return vozes;
  try {
    let { voices } = await TextToSpeech.getSupportedVoices();
    // No navegador a lista chega depois ("voiceschanged")
    if ((!voices || !voices.length) && !ehNativo && "speechSynthesis" in window) {
      await new Promise((r) => {
        const tempo = setTimeout(r, 1500);
        window.speechSynthesis.addEventListener("voiceschanged", () => {
          clearTimeout(tempo);
          r();
        }, { once: true });
      });
      ({ voices } = await TextToSpeech.getSupportedVoices());
    }
    vozes = (voices || []).map((v, indice) => ({
      indice, nome: v.name || v.voiceURI || `Voz ${indice + 1}`, lang: v.lang || "", local: v.localService !== false
    }));
  } catch (erro) {
    console.warn("Vozes:", erro);
    vozes = [];
  }
  const peso = (v) => (ehBrasil(v.lang) ? 0 : ehPortugues(v.lang) ? 1 : 2) + (v.local ? 0 : 0.5);
  vozes.sort((a, b) => peso(a) - peso(b) || a.nome.localeCompare(b.nome));
  return vozes;
}

/** A voz escolhida (pelo nome, que não muda quando o aparelho instala outras) ou a melhor em português. */
export async function vozEscolhida() {
  const lista = await listarVozes();
  if (config.vozNome) {
    const achada = lista.find((v) => v.nome === config.vozNome);
    if (achada) return achada;
  }
  return lista.find((v) => ehBrasil(v.lang)) || lista.find((v) => ehPortugues(v.lang)) || null;
}

export function temVozEmPortugues() {
  return Boolean(vozes && vozes.some((v) => ehPortugues(v.lang)));
}

/**
 * Fala um texto. Resolve "fim" quando termina, "parado" se parar() foi chamado e "erro" se o motor falhou.
 * @returns {Promise<"fim"|"parado"|"erro">}
 */
export async function falar(texto) {
  const voz = await vozEscolhida();
  return new Promise((resolver) => {
    let terminou = false;
    const fim = (resultado) => {
      if (terminou) return;
      terminou = true;
      if (cancelarAtual === cancelar) cancelarAtual = null;
      resolver(resultado);
    };
    const cancelar = () => fim("parado");
    cancelarAtual = cancelar;
    TextToSpeech.speak({
      text: texto,
      lang: voz ? voz.lang.replace("_", "-") : "pt-BR",
      voice: voz ? voz.indice : undefined,
      rate: config.velocidade,
      pitch: config.tom,
      volume: 1,
      category: "playback"
    })
      .then(() => fim("fim"))
      .catch((erro) => {
        // Parar no meio também cai aqui no navegador ("interrupted"/"canceled")
        const motivo = String((erro && (erro.error || erro.message)) || erro);
        if (/interrupt|cancel/i.test(motivo)) fim("parado");
        else {
          console.warn("Voz:", erro);
          fim("erro");
        }
      });
  });
}

export async function parar() {
  if (cancelarAtual) cancelarAtual();
  try {
    await TextToSpeech.stop();
  } catch {
    // nada falando
  }
}

/** Android: abre a tela do sistema para instalar vozes (ex.: português do Brasil). */
export async function abrirInstalacaoDeVozes() {
  if (!ehNativo) return false;
  try {
    await TextToSpeech.openInstall();
    vozes = null;
    return true;
  } catch (erro) {
    console.warn("openInstall:", erro);
    return false;
  }
}
