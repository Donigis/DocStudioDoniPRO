// Último passo de toda exportação: gravar em Documentos/DocStudio ou abrir o "Compartilhar" do Android.
import { salvarArquivo, compartilharArquivo } from "../core/arquivos-nativos.js";
import { menuAcoes } from "../ui/modais.js";
import { mostrarToast } from "../ui/toast.js";

async function salvar(blob, nome) {
  try {
    const r = await salvarArquivo(blob, nome);
    mostrarToast(`Salvo em ${r.onde}`, "sucesso", 4000);
    return true;
  } catch (erro) {
    console.error("Salvar arquivo:", erro);
    mostrarToast("Não deu para salvar: " + ((erro && erro.message) || erro), "erro", 4500);
    return false;
  }
}

async function compartilhar(blob, nome, titulo) {
  try {
    return await compartilharArquivo(blob, nome, titulo);
  } catch (erro) {
    console.error("Compartilhar arquivo:", erro);
    mostrarToast("Não deu para compartilhar: " + ((erro && erro.message) || erro), "erro", 4500);
    return false;
  }
}

/**
 * Entrega o arquivo pronto.
 * @param {Blob} blob
 * @param {string} nome
 * @param {{ acao?: "salvar"|"compartilhar"|null, titulo?: string }} opcoes  sem acao: pergunta
 */
export function entregarArquivo(blob, nome, { acao = null, titulo = "Compartilhar documento" } = {}) {
  if (acao === "salvar") return salvar(blob, nome);
  if (acao === "compartilhar") return compartilhar(blob, nome, titulo);
  menuAcoes({
    titulo: nome,
    itens: [
      { icone: "download", rotulo: "Salvar no aparelho (Documentos)", acao: () => salvar(blob, nome) },
      { icone: "share-2", rotulo: "Compartilhar (WhatsApp, e-mail, Drive...)", acao: () => compartilhar(blob, nome, titulo) }
    ]
  });
  return Promise.resolve(true);
}
