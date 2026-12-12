// Entrada de arquivos na biblioteca: seletor, arrastar e soltar, "Abrir com..." do Android.
import { escolherArquivos, lerUrlRecebida } from "../core/arquivos-nativos.js";
import { adicionarArquivo } from "../storage/banco.js";
import { formatarTamanho } from "../core/util.js";
import { mostrarCarregando, atualizarCarregando, esconderCarregando } from "./carregando.js";
import { mostrarToast } from "./toast.js";
import { abrirDocumento } from "./workspace.js";

/**
 * Guarda os arquivos no banco. Um arquivo só = abre direto; vários = ficam na biblioteca.
 * @param {File[]|Blob[]} arquivos
 */
export async function importarArquivos(arquivos) {
  const lista = Array.from(arquivos || []);
  if (!lista.length) return;
  mostrarCarregando("Guardando na biblioteca...", "");
  const ids = [];
  let repetidos = 0;
  const falhas = [];
  try {
    for (let i = 0; i < lista.length; i++) {
      const arquivo = lista[i];
      const nome = arquivo.name || "Documento";
      atualizarCarregando(
        lista.length > 1 ? `Guardando ${i + 1} de ${lista.length}...` : "Guardando na biblioteca...",
        `${nome} • ${formatarTamanho(arquivo.size)}`
      );
      try {
        const r = await adicionarArquivo(arquivo, nome);
        ids.push(r.id);
        if (r.jaExistia) repetidos++;
      } catch (erro) {
        console.error("Falha ao guardar", nome, erro);
        falhas.push(nome);
      }
    }
  } finally {
    esconderCarregando();
  }

  if (falhas.length) {
    const motivo = falhas.length === lista.length ? "Não deu para guardar" : "Alguns não foram guardados";
    mostrarToast(`${motivo}: ${falhas.slice(0, 2).join(", ")}${falhas.length > 2 ? "…" : ""}`, "erro", 4500);
  }
  if (ids.length === 1) {
    if (repetidos) mostrarToast("Já estava na biblioteca: continuando de onde parou", "info");
    await abrirDocumento(ids[0]);
  } else if (ids.length > 1) {
    const novos = ids.length - repetidos;
    mostrarToast(`${novos} arquivo(s) adicionado(s)${repetidos ? `, ${repetidos} já existiam` : ""}`, "sucesso");
  }
}

export async function importarPeloSeletor() {
  const arquivos = await escolherArquivos({ multiplos: true });
  await importarArquivos(arquivos);
}

/** Arquivo que chegou pelo "Abrir com..." (content:// ou file://). */
export async function importarDaUrl(url) {
  let recebido;
  mostrarCarregando("Abrindo arquivo...", "Recebido de outro app");
  try {
    recebido = await lerUrlRecebida(url);
  } catch (erro) {
    console.error("Falha ao ler o arquivo recebido:", url, erro);
    mostrarToast("Não consegui ler esse arquivo. Tente abrir pelo botão Abrir arquivo.", "erro", 5000);
    return;
  } finally {
    esconderCarregando();
  }
  const arquivo = new File([recebido.blob], recebido.nome, { type: recebido.blob.type || "" });
  await importarArquivos([arquivo]);
}

/** Arrastar e soltar (tablet com mouse / navegador no PC). */
export function ativarArrastarSoltar(alvo = document.body) {
  let profundidade = 0;
  const marcar = (ligado) => alvo.classList.toggle("arrastando-arquivo", ligado);
  alvo.addEventListener("dragenter", (e) => {
    if (!e.dataTransfer || ![...e.dataTransfer.types].includes("Files")) return;
    e.preventDefault();
    profundidade++;
    marcar(true);
  });
  alvo.addEventListener("dragover", (e) => {
    if (e.dataTransfer && [...e.dataTransfer.types].includes("Files")) e.preventDefault();
  });
  alvo.addEventListener("dragleave", () => {
    profundidade = Math.max(0, profundidade - 1);
    if (!profundidade) marcar(false);
  });
  alvo.addEventListener("drop", (e) => {
    if (!e.dataTransfer || !e.dataTransfer.files.length) return;
    e.preventDefault();
    profundidade = 0;
    marcar(false);
    importarArquivos(e.dataTransfer.files);
  });
}
