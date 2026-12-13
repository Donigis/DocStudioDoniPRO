// Entrada e saída de arquivos: seletor do Android, "Abrir com...", salvar em Documentos e compartilhar.
// No navegador cada função tem um equivalente (input de arquivo, download, navigator.share).
import { Capacitor } from "@capacitor/core";
import { App } from "@capacitor/app";
import { Filesystem, Directory } from "@capacitor/filesystem";
import { Share } from "@capacitor/share";
import { ehNativo } from "./plataforma.js";
import { base64ParaBlob, blobParaBase64, nomeDeArquivoSeguro, comPrazo } from "./util.js";
import { aceitarNoSeletor } from "./detectar-formato.js";

const PASTA_APP = "DocStudio";

/**
 * Abre o seletor de arquivos do sistema. No Android o WebView do Capacitor mostra o seletor nativo.
 * @param {{ multiplos?: boolean }} opcoes
 * @returns {Promise<File[]>} lista vazia se a pessoa cancelar
 */
export function escolherArquivos({ multiplos = true } = {}) {
  return new Promise((resolver) => {
    const entrada = document.createElement("input");
    entrada.type = "file";
    entrada.multiple = multiplos;
    entrada.accept = aceitarNoSeletor();
    entrada.style.display = "none";
    let respondeu = false;
    const responder = (arquivos) => {
      if (respondeu) return;
      respondeu = true;
      entrada.remove();
      resolver(arquivos);
    };
    entrada.addEventListener("change", () => responder(Array.from(entrada.files || [])));
    // Navegadores novos avisam o cancelamento
    entrada.addEventListener("cancel", () => responder([]));
    document.body.appendChild(entrada);
    entrada.click();
  });
}

function nomeDaUrl(url) {
  try {
    const semConsulta = String(url).split(/[?#]/)[0];
    const ultimo = decodeURIComponent(semConsulta.substring(semConsulta.lastIndexOf("/") + 1));
    // content://.../document/primary:Download/livro.epub → "livro.epub"
    const depoisDoisPontos = ultimo.includes(":") ? ultimo.substring(ultimo.lastIndexOf(":") + 1) : ultimo;
    const final = depoisDoisPontos.substring(depoisDoisPontos.lastIndexOf("/") + 1);
    return final || "Documento";
  } catch {
    return "Documento";
  }
}

/**
 * Jeito rápido: o servidor interno do Capacitor entrega o content:// direto (_capacitor_content_), em binário.
 * Não passa o arquivo inteiro como texto base64 pela ponte (com PDF grande isso travava ou demorava muito).
 */
async function lerPeloServidorInterno(url) {
  const endereco = Capacitor.convertFileSrc(url);
  if (!endereco || endereco === url) throw new Error("endereço não convertido");
  const resposta = await fetch(endereco);
  if (!resposta.ok) throw new Error(`servidor interno respondeu ${resposta.status}`);
  const blob = await resposta.blob();
  if (!blob.size) throw new Error("arquivo veio vazio");
  return blob;
}

/** Jeito antigo (reserva): o plugin lê e manda em base64. */
async function lerPeloPlugin(url) {
  const lido = await Filesystem.readFile({ path: url });
  return typeof lido.data === "string" ? base64ParaBlob(lido.data) : lido.data;
}

/**
 * Lê um arquivo recebido pelo "Abrir com..." (content:// ou file://).
 * @returns {Promise<{ blob: Blob, nome: string }>}
 */
export async function lerUrlRecebida(url) {
  let nome = nomeDaUrl(url);
  try {
    const info = await comPrazo(Filesystem.stat({ path: url }), 5000, "stat demorou");
    if (info && info.name) nome = info.name;
  } catch (erro) {
    console.warn("stat da URL recebida falhou (seguindo com o nome da URL):", erro);
  }
  let blob;
  try {
    blob = await comPrazo(lerPeloServidorInterno(url), 60000, "leitura pelo servidor interno demorou");
  } catch (erro) {
    console.warn("Leitura direta falhou, tentando pelo plugin:", erro);
    blob = await comPrazo(lerPeloPlugin(url), 120000,
      "O arquivo demorou demais para chegar do outro app. Tente pelo botão Abrir arquivo.");
  }
  return { blob, nome };
}

/**
 * Escuta o "Abrir com..." do Android: arquivo que abriu o app (início frio) e os que chegam com o app aberto.
 * @param {(url: string) => void} aoReceber
 */
export async function iniciarAbrirCom(aoReceber) {
  if (!ehNativo) return;
  const ehArquivo = (url) => /^(content|file):\/\//i.test(String(url || ""));
  App.addListener("appUrlOpen", ({ url }) => {
    if (ehArquivo(url)) aoReceber(url);
  });
  try {
    const inicial = await App.getLaunchUrl();
    if (inicial && ehArquivo(inicial.url)) aoReceber(inicial.url);
  } catch (erro) {
    console.warn("getLaunchUrl:", erro);
  }
}

function baixarNoNavegador(blob, nome) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = nome;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

/**
 * Grava o arquivo em Documentos/DocStudio (Android) ou baixa (navegador).
 * Se o Android recusar a pasta pública, grava na pasta do app e devolve onde ficou.
 * @returns {Promise<{ onde: string, uri?: string }>}
 */
export async function salvarArquivo(blob, nome) {
  const seguro = nomeDeArquivoSeguro(nome);
  if (!ehNativo) {
    baixarNoNavegador(blob, seguro);
    return { onde: "Downloads do navegador" };
  }
  const data = await blobParaBase64(blob);
  try {
    const r = await Filesystem.writeFile({
      path: `${PASTA_APP}/${seguro}`, data, directory: Directory.Documents, recursive: true
    });
    return { onde: `Documentos/${PASTA_APP}/${seguro}`, uri: r.uri };
  } catch (erro) {
    console.warn("Documentos recusado, gravando na pasta do app:", erro);
    const r = await Filesystem.writeFile({
      path: `${PASTA_APP}/${seguro}`, data, directory: Directory.External, recursive: true
    });
    return { onde: `Android/data/…/files/${PASTA_APP}/${seguro}`, uri: r.uri };
  }
}

/**
 * Abre o menu "Compartilhar" do Android (WhatsApp, e-mail, Drive…) com o arquivo.
 * @returns {Promise<boolean>} false se a pessoa cancelou
 */
export async function compartilharArquivo(blob, nome, titulo = "Compartilhar documento") {
  const seguro = nomeDeArquivoSeguro(nome);
  if (ehNativo) {
    const data = await blobParaBase64(blob);
    const escrito = await Filesystem.writeFile({
      path: `compartilhar/${seguro}`, data, directory: Directory.Cache, recursive: true
    });
    try {
      await Share.share({ title: titulo, files: [escrito.uri], dialogTitle: titulo });
      return true;
    } catch (erro) {
      if (String(erro && erro.message).toLowerCase().includes("cancel")) return false;
      throw erro;
    }
  }
  const arquivo = new File([blob], seguro, { type: blob.type || "application/octet-stream" });
  if (navigator.canShare && navigator.canShare({ files: [arquivo] })) {
    try {
      await navigator.share({ files: [arquivo], title: titulo });
      return true;
    } catch (erro) {
      if (erro && erro.name === "AbortError") return false;
      throw erro;
    }
  }
  baixarNoNavegador(blob, seguro);
  return true;
}
