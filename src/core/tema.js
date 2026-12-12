// Temas do app/leitura + filtro de brilho e de luz azul.
// Fica no localStorage (leitura síncrona na abertura: evita a tela "piscar" no tema errado).
import { sincronizarBarraStatus } from "./plataforma.js";
import { emitir } from "./estado.js";

export const TEMAS = [
  { id: "claro", nome: "Claro", amostra: "#ffffff", tinta: "#0f172a" },
  { id: "escuro", nome: "Escuro", amostra: "#0f172a", tinta: "#f1f5f9" },
  { id: "sepia", nome: "Sépia", amostra: "#f4ecd8", tinta: "#5b4636" },
  { id: "amoled", nome: "AMOLED", amostra: "#000000", tinta: "#d4d4d4" },
  { id: "contraste", nome: "Alto contraste", amostra: "#000000", tinta: "#ffff00" }
];
const ESCUROS = new Set(["escuro", "amoled", "contraste"]);
const CHAVE = "docstudio_visual_v1";

const padrao = { tema: null, brilho: 100, luzQuente: 0 };
let visual = { ...padrao };

function ler() {
  try {
    return { ...padrao, ...JSON.parse(localStorage.getItem(CHAVE) || "{}") };
  } catch {
    return { ...padrao };
  }
}

function gravar() {
  localStorage.setItem(CHAVE, JSON.stringify(visual));
}

function garantirCamadas() {
  for (const id of ["filtro-brilho", "filtro-noturno"]) {
    if (!document.getElementById(id)) {
      const camada = document.createElement("div");
      camada.id = id;
      camada.setAttribute("aria-hidden", "true");
      document.body.appendChild(camada);
    }
  }
}

export function temaEscuro(id = visual.tema) {
  return ESCUROS.has(id);
}

export function temaAtual() {
  return visual.tema;
}

export function aplicarTema(id) {
  if (!TEMAS.some((t) => t.id === id)) id = "claro";
  visual.tema = id;
  const raiz = document.documentElement;
  raiz.dataset.tema = id;
  raiz.classList.toggle("dark", ESCUROS.has(id));
  const cor = getComputedStyle(raiz).getPropertyValue("--cor-barra-status").trim() || "#ffffff";
  const meta = document.querySelector("meta[name=theme-color]");
  if (meta) meta.setAttribute("content", cor);
  sincronizarBarraStatus(cor, ESCUROS.has(id));
  gravar();
  emitir("tema:mudou", id);
}

export function proximoTema() {
  const i = TEMAS.findIndex((t) => t.id === visual.tema);
  aplicarTema(TEMAS[(i + 1) % TEMAS.length].id);
}

/** Brilho de 30 a 100 (%). Abaixo de 100 escurece a tela por cima. */
export function definirBrilho(valor) {
  visual.brilho = Math.max(30, Math.min(100, Number(valor) || 100));
  document.documentElement.style.setProperty("--filtro-escuro", String((100 - visual.brilho) / 100 * 0.85));
  gravar();
}

/** Luz quente (filtro de luz azul) de 0 a 100 (%). */
export function definirLuzQuente(valor) {
  visual.luzQuente = Math.max(0, Math.min(100, Number(valor) || 0));
  document.documentElement.style.setProperty("--filtro-quente", String(visual.luzQuente / 100 * 0.35));
  gravar();
}

export function obterVisual() {
  return { ...visual };
}

export function iniciarTema() {
  visual = ler();
  garantirCamadas();
  const inicial = visual.tema || (window.matchMedia("(prefers-color-scheme: dark)").matches ? "escuro" : "claro");
  aplicarTema(inicial);
  definirBrilho(visual.brilho);
  definirLuzQuente(visual.luzQuente);
}
