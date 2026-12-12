// Banco local (IndexedDB via Dexie). Guarda o arquivo original (Blob), o conteúdo editado,
// a posição de leitura, marcadores, anotações, pastas e configurações.
// Os metadados ficam separados do conteúdo: a biblioteca lista centenas de livros sem carregar nenhum arquivo.
import Dexie from "dexie";
import { gerarId, normalizarBusca } from "../core/util.js";
import { emitir } from "../core/estado.js";
import { identificarArquivo, formatoPorExtensao } from "../core/detectar-formato.js";

export const db = new Dexie("docstudio_pro");

// pastaId 0 = sem pasta. favorito 0/1 (IndexedDB não indexa true/false).
db.version(1).stores({
  documentos: "id, nomeBusca, grupo, pastaId, favorito, abertoEm, atualizadoEm, criadoEm, impressao",
  conteudos: "docId",
  posicoes: "docId",
  marcadores: "++id, docId, criadoEm",
  anotacoes: "++id, docId, criadoEm",
  pastas: "++id, nome",
  config: "chave"
});

function avisarMudanca(motivo, docId) {
  emitir("biblioteca:mudou", { motivo, docId });
}

/** Pede ao navegador para não apagar o banco quando faltar espaço. */
export async function pedirArmazenamentoPersistente() {
  try {
    if (navigator.storage && navigator.storage.persist) {
      const jaEra = await navigator.storage.persisted();
      return jaEra || (await navigator.storage.persist());
    }
  } catch (erro) {
    console.warn("storage.persist:", erro);
  }
  return false;
}

/** @returns {Promise<{ usado: number, total: number } | null>} */
export async function espacoUsado() {
  try {
    if (navigator.storage && navigator.storage.estimate) {
      const e = await navigator.storage.estimate();
      return { usado: e.usage || 0, total: e.quota || 0 };
    }
  } catch (erro) {
    console.warn("storage.estimate:", erro);
  }
  return null;
}

// ---------------------------------------------------------------------------------------------------------------
// DOCUMENTOS
// ---------------------------------------------------------------------------------------------------------------

function montarRegistro({ id, nome, formato, tamanho, origem }) {
  const agora = Date.now();
  return {
    id,
    nome,
    nomeBusca: normalizarBusca(nome),
    ext: formato.ext,
    tipo: formato.tipo,
    grupo: formato.grupo,
    rotulo: formato.rotulo,
    mime: formato.mime,
    linguagem: formato.linguagem || null,
    tamanho: tamanho || 0,
    pastaId: 0,
    favorito: 0,
    progresso: 0,
    paginaAtual: 0,
    paginasTotal: 0,
    origem,
    editado: 0,
    impressao: `${normalizarBusca(nome)}|${tamanho || 0}`,
    criadoEm: agora,
    atualizadoEm: agora,
    abertoEm: agora
  };
}

/**
 * Guarda um arquivo recebido (seletor, arrastar ou "Abrir com...").
 * Se o mesmo arquivo (nome + tamanho) já está na biblioteca, reaproveita: o progresso e as notas continuam.
 * @param {Blob} blob
 * @param {string} nomeOriginal
 * @returns {Promise<{ id: string, jaExistia: boolean }>}
 */
export async function adicionarArquivo(blob, nomeOriginal) {
  const { nome, formato } = await identificarArquivo(blob, nomeOriginal, blob.type);
  const impressao = `${normalizarBusca(nome)}|${blob.size}`;
  const existente = await db.documentos.where("impressao").equals(impressao).first();
  if (existente) {
    await db.documentos.update(existente.id, { abertoEm: Date.now() });
    avisarMudanca("aberto", existente.id);
    return { id: existente.id, jaExistia: true };
  }
  const id = gerarId("doc");
  const registro = montarRegistro({ id, nome, formato, tamanho: blob.size, origem: "arquivo" });
  const tipoBlob = blob.type || formato.mime;
  const blobFinal = blob.type === tipoBlob ? blob : new Blob([blob], { type: tipoBlob });
  await db.transaction("rw", db.documentos, db.conteudos, async () => {
    await db.documentos.add(registro);
    await db.conteudos.put({ docId: id, blob: blobFinal, html: null, planilha: null });
  });
  avisarMudanca("adicionado", id);
  return { id, jaExistia: false };
}

/**
 * Cria um documento ou planilha do zero.
 * @param {"documento"|"planilha"} tipo
 */
export async function criarDocumentoNovo(tipo) {
  const id = gerarId(tipo === "planilha" ? "planilha" : "doc");
  const ehPlanilha = tipo === "planilha";
  const nome = ehPlanilha ? "Nova Planilha.xlsx" : "Novo Documento.docx";
  const formato = formatoPorExtensao(ehPlanilha ? "xlsx" : "docx");
  const registro = montarRegistro({ id, nome, formato, tamanho: 0, origem: "novo" });
  registro.editado = 1;
  registro.impressao = `novo|${id}`;
  // Começa em branco: o editor mostra "Comece a escrever..." e a planilha, a grade vazia
  const conteudo = ehPlanilha
    ? { docId: id, blob: null, html: null, planilha: { ordem: ["Planilha1"], abas: { Planilha1: [[""]] }, larguras: {} } }
    : { docId: id, blob: null, html: "<p></p>", planilha: null };
  await db.transaction("rw", db.documentos, db.conteudos, async () => {
    await db.documentos.add(registro);
    await db.conteudos.put(conteudo);
  });
  avisarMudanca("adicionado", id);
  return id;
}

export function obterDocumento(id) {
  return db.documentos.get(id);
}

/** @returns {Promise<{ docId: string, blob: Blob|null, html: string|null, planilha: object|null } | undefined>} */
export function obterConteudo(id) {
  return db.conteudos.get(id);
}

/**
 * Grava o conteúdo editado (editor ou planilha). Não apaga o arquivo original (blob):
 * a pessoa pode exportar a versão editada e o original continua guardado.
 */
export async function salvarConteudoEditado(id, { html, planilha }) {
  await db.transaction("rw", db.documentos, db.conteudos, async () => {
    const atual = (await db.conteudos.get(id)) || { docId: id, blob: null };
    if (html !== undefined) atual.html = html;
    if (planilha !== undefined) atual.planilha = planilha;
    await db.conteudos.put(atual);
    const tamanho = (html ? html.length : 0) + (planilha ? JSON.stringify(planilha).length : 0);
    await db.documentos.update(id, {
      editado: 1,
      atualizadoEm: Date.now(),
      tamanho: atual.blob ? atual.blob.size : tamanho
    });
  });
  avisarMudanca("editado", id);
}

export async function marcarAberto(id) {
  await db.documentos.update(id, { abertoEm: Date.now() });
  avisarMudanca("aberto", id);
}

export async function renomearDocumento(id, novoNome) {
  const nome = String(novoNome || "").trim();
  if (!nome) return;
  await db.documentos.update(id, { nome, nomeBusca: normalizarBusca(nome), atualizadoEm: Date.now() });
  avisarMudanca("renomeado", id);
}

export async function alternarFavorito(id) {
  const doc = await db.documentos.get(id);
  if (!doc) return false;
  const novo = doc.favorito ? 0 : 1;
  await db.documentos.update(id, { favorito: novo });
  avisarMudanca("favorito", id);
  return Boolean(novo);
}

export async function moverParaPasta(id, pastaId) {
  await db.documentos.update(id, { pastaId: Number(pastaId) || 0 });
  avisarMudanca("movido", id);
}

/**
 * Progresso de leitura (0 a 1), página atual e total. Usado pelos leitores da fase 3.
 */
export async function atualizarProgresso(id, { progresso, paginaAtual, paginasTotal }) {
  const campos = {};
  if (typeof progresso === "number") campos.progresso = Math.max(0, Math.min(1, progresso));
  if (typeof paginaAtual === "number") campos.paginaAtual = paginaAtual;
  if (typeof paginasTotal === "number") campos.paginasTotal = paginasTotal;
  if (!Object.keys(campos).length) return;
  await db.documentos.update(id, campos);
}

/** Apaga o documento e tudo o que é dele (conteúdo, posição, marcadores, anotações). */
export async function excluirDocumento(id) {
  await db.transaction("rw", [db.documentos, db.conteudos, db.posicoes, db.marcadores, db.anotacoes], async () => {
    await db.documentos.delete(id);
    await db.conteudos.delete(id);
    await db.posicoes.delete(id);
    await db.marcadores.where("docId").equals(id).delete();
    await db.anotacoes.where("docId").equals(id).delete();
  });
  avisarMudanca("excluido", id);
}

/**
 * Lista para a biblioteca.
 * @param {{ aba: "recentes"|"favoritos"|"pastas", pastaId?: number|null, busca?: string, ordem?: string }} filtro
 */
export async function listarDocumentos({ aba = "recentes", pastaId = null, busca = "", ordem = "abertoEm" } = {}) {
  let lista;
  if (aba === "favoritos") {
    lista = await db.documentos.where("favorito").equals(1).toArray();
  } else if (aba === "pastas" && pastaId !== null && pastaId !== undefined) {
    lista = await db.documentos.where("pastaId").equals(Number(pastaId)).toArray();
  } else {
    lista = await db.documentos.toArray();
  }
  const termo = normalizarBusca(busca);
  if (termo) {
    const partes = termo.split(/\s+/);
    lista = lista.filter((d) => partes.every((p) => d.nomeBusca.includes(p) || d.ext === p));
  }
  if (ordem === "nome") {
    lista.sort((a, b) => a.nomeBusca.localeCompare(b.nomeBusca, "pt-BR"));
  } else if (ordem === "tamanho") {
    lista.sort((a, b) => b.tamanho - a.tamanho);
  } else {
    lista.sort((a, b) => b.abertoEm - a.abertoEm);
  }
  return lista;
}

export function contarDocumentos() {
  return db.documentos.count();
}

// ---------------------------------------------------------------------------------------------------------------
// PASTAS
// ---------------------------------------------------------------------------------------------------------------

export const CORES_PASTA = ["#2563eb", "#059669", "#d97706", "#dc2626", "#7c3aed", "#db2777", "#0891b2", "#475569"];

/** @returns {Promise<Array<{ id: number, nome: string, cor: string, quantidade: number }>>} */
export async function listarPastas() {
  const pastas = await db.pastas.toArray();
  const contagem = new Map();
  await db.documentos.each((d) => {
    if (d.pastaId) contagem.set(d.pastaId, (contagem.get(d.pastaId) || 0) + 1);
  });
  return pastas
    .map((p) => ({ ...p, quantidade: contagem.get(p.id) || 0 }))
    .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
}

export async function criarPasta(nome, cor) {
  const limpo = String(nome || "").trim();
  if (!limpo) return null;
  const total = await db.pastas.count();
  const id = await db.pastas.add({ nome: limpo, cor: cor || CORES_PASTA[total % CORES_PASTA.length], criadoEm: Date.now() });
  avisarMudanca("pasta", null);
  return id;
}

export async function renomearPasta(id, nome) {
  const limpo = String(nome || "").trim();
  if (!limpo) return;
  await db.pastas.update(Number(id), { nome: limpo });
  avisarMudanca("pasta", null);
}

/** Apaga a pasta. Os documentos dela NÃO são apagados: voltam para "sem pasta". */
export async function excluirPasta(id) {
  const n = Number(id);
  await db.transaction("rw", db.pastas, db.documentos, async () => {
    await db.documentos.where("pastaId").equals(n).modify({ pastaId: 0 });
    await db.pastas.delete(n);
  });
  avisarMudanca("pasta", null);
}

export function obterPasta(id) {
  return db.pastas.get(Number(id));
}

// ---------------------------------------------------------------------------------------------------------------
// POSIÇÃO DE LEITURA, MARCADORES, ANOTAÇÕES (usados pelas fases 3 e 4)
// ---------------------------------------------------------------------------------------------------------------

/** @param {{ modo: string, valor: any }} posicao  ex.: { modo: "rolagem", valor: 0.42 } ou { modo: "epub", valor: "epubcfi(...)" } */
export function salvarPosicao(docId, posicao) {
  return db.posicoes.put({ docId, ...posicao, atualizadoEm: Date.now() });
}

export function obterPosicao(docId) {
  return db.posicoes.get(docId);
}

export function adicionarMarcador(docId, { rotulo, posicao }) {
  return db.marcadores.add({ docId, rotulo, posicao, criadoEm: Date.now() });
}

export function listarMarcadores(docId) {
  return db.marcadores.where("docId").equals(docId).sortBy("criadoEm");
}

export function excluirMarcador(id) {
  return db.marcadores.delete(id);
}

/** @param {{ cor: string, texto: string, nota?: string, ancora: any }} dados */
export function adicionarAnotacao(docId, dados) {
  return db.anotacoes.add({ docId, ...dados, criadoEm: Date.now() });
}

export function atualizarAnotacao(id, campos) {
  return db.anotacoes.update(id, campos);
}

export function listarAnotacoes(docId) {
  return db.anotacoes.where("docId").equals(docId).sortBy("criadoEm");
}

export function excluirAnotacao(id) {
  return db.anotacoes.delete(id);
}

// ---------------------------------------------------------------------------------------------------------------
// CONFIGURAÇÕES (tipografia, voz, impressão…)
// ---------------------------------------------------------------------------------------------------------------

export async function lerConfig(chave, padrao = null) {
  const r = await db.config.get(chave);
  return r ? r.valor : padrao;
}

export function gravarConfig(chave, valor) {
  return db.config.put({ chave, valor });
}
