// Ponte com o Android (Capacitor). No navegador tudo vira "sem efeito" e o app continua funcionando.
import { Capacitor } from "@capacitor/core";
import { App } from "@capacitor/app";
import { StatusBar, Style } from "@capacitor/status-bar";
import { SplashScreen } from "@capacitor/splash-screen";

export const ehNativo = Capacitor.isNativePlatform();
export const plataforma = Capacitor.getPlatform(); // "android" | "web"

// Pilha de "coisas abertas" (modais, gavetas, leitor). O botão Voltar fecha a de cima.
const pilhaVoltar = [];

/**
 * Registra uma ação para o botão Voltar físico. Devolve a função que remove o registro.
 * @param {() => void} fechar
 */
export function empilharVoltar(fechar) {
  pilhaVoltar.push(fechar);
  return () => {
    const i = pilhaVoltar.lastIndexOf(fechar);
    if (i >= 0) pilhaVoltar.splice(i, 1);
  };
}

let ultimoVoltarNaHome = 0;

export async function iniciarPlataforma({ aoSairPedido } = {}) {
  if (!ehNativo) return;

  App.addListener("backButton", () => {
    const fechar = pilhaVoltar.pop();
    if (fechar) {
      fechar();
      return;
    }
    // Na tela inicial: dois toques em 2 segundos para sair (como os leitores do Android).
    const agora = Date.now();
    if (agora - ultimoVoltarNaHome < 2000) {
      App.exitApp();
    } else {
      ultimoVoltarNaHome = agora;
      if (aoSairPedido) aoSairPedido();
    }
  });

  try {
    await SplashScreen.hide();
  } catch (erro) {
    console.warn("SplashScreen:", erro);
  }
}

let telaCheiaAtiva = false;

/** Tela cheia: no Android esconde a barra de status; no navegador usa o Fullscreen API. */
export async function definirTelaCheia(ligar) {
  telaCheiaAtiva = Boolean(ligar);
  try {
    if (ehNativo) {
      if (telaCheiaAtiva) await StatusBar.hide();
      else await StatusBar.show();
    } else if (telaCheiaAtiva && !document.fullscreenElement && document.documentElement.requestFullscreen) {
      await document.documentElement.requestFullscreen();
    } else if (!telaCheiaAtiva && document.fullscreenElement && document.exitFullscreen) {
      await document.exitFullscreen();
    }
  } catch (erro) {
    console.warn("Tela cheia:", erro);
  }
  return telaCheiaAtiva;
}

export function emTelaCheia() {
  return telaCheiaAtiva;
}

/**
 * Pinta a barra de status do Android com a cor do tema.
 * @param {string} cor   cor de fundo em hexadecimal
 * @param {boolean} escuro  true quando o fundo é escuro (ícones claros)
 */
export async function sincronizarBarraStatus(cor, escuro) {
  if (!ehNativo) return;
  try {
    await StatusBar.setBackgroundColor({ color: cor });
    await StatusBar.setStyle({ style: escuro ? Style.Dark : Style.Light });
  } catch (erro) {
    console.warn("StatusBar:", erro);
  }
}
