// Salvamento automático: espera a pessoa parar de digitar e grava.
// Também grava na hora quando o app vai para o fundo (trocar de app, bloquear a tela, botão Home).
import { App } from "@capacitor/app";
import { ehNativo } from "../core/plataforma.js";
import { emitir } from "../core/estado.js";

const ativos = new Set();

async function gravarTodos() {
  await Promise.all([...ativos].map((a) => a.salvarAgora()));
}

let ganchosInstalados = false;
function instalarGanchos() {
  if (ganchosInstalados) return;
  ganchosInstalados = true;
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") gravarTodos();
  });
  window.addEventListener("pagehide", () => gravarTodos());
  if (ehNativo) {
    App.addListener("pause", () => gravarTodos());
  }
}

/**
 * @param {() => Promise<void>} salvar  função que grava (ex.: banco.salvarConteudoEditado)
 * @param {{ atraso?: number, nome?: string }} opcoes
 * @returns {{ agendar: () => void, salvarAgora: () => Promise<void>, encerrar: () => Promise<void>, pendente: () => boolean }}
 */
export function criarAutoSave(salvar, { atraso = 1200, nome = "documento" } = {}) {
  instalarGanchos();
  let timer = null;
  let sujo = false;
  let gravando = null;

  async function salvarAgora() {
    clearTimeout(timer);
    timer = null;
    if (!sujo) return gravando || undefined;
    // Se já está gravando, espera e grava de novo (a mudança nova não pode se perder)
    if (gravando) {
      await gravando;
      if (!sujo) return undefined;
    }
    sujo = false;
    emitir("autosave:status", { nome, status: "salvando" });
    gravando = (async () => {
      try {
        await salvar();
        emitir("autosave:status", { nome, status: "salvo", quando: Date.now() });
      } catch (erro) {
        sujo = true;
        console.error("Falha no salvamento automático:", erro);
        emitir("autosave:status", { nome, status: "erro", erro });
      } finally {
        gravando = null;
      }
    })();
    return gravando;
  }

  const controle = {
    agendar() {
      sujo = true;
      emitir("autosave:status", { nome, status: "pendente" });
      clearTimeout(timer);
      timer = setTimeout(salvarAgora, atraso);
    },
    salvarAgora,
    async encerrar() {
      await salvarAgora();
      ativos.delete(controle);
    },
    pendente: () => sujo || Boolean(gravando)
  };
  ativos.add(controle);
  return controle;
}
