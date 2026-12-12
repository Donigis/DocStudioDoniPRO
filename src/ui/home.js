// Biblioteca (tela inicial): Recentes, Favoritos, Pastas, busca, criar do zero e abrir arquivo.
import { estado, ouvir } from "../core/estado.js";
import { desenharIcones } from "../core/icones.js";
import { escapeHtml, formatarTamanho, formatarDataRelativa, debounce } from "../core/util.js";
import { ESTILO_GRUPO } from "../core/detectar-formato.js";
import {
  listarDocumentos, listarPastas, criarPasta, renomearPasta, excluirPasta, obterPasta, alternarFavorito,
  renomearDocumento, moverParaPasta, excluirDocumento, obterDocumento, criarDocumentoNovo,
  espacoUsado, contarDocumentos, CORES_PASTA, db
} from "../storage/banco.js";
import { abrirFolha, confirmar, pedirTexto, menuAcoes } from "./modais.js";
import { mostrarToast } from "./toast.js";
import { importarPeloSeletor } from "./importar.js";
import { abrirDocumento } from "./workspace.js";
import { abrirPainelLeitura } from "./painel-leitura.js";
import { abrirEditor, abrirNoModoCerto, podeEditar } from "../editors/abrir-editor.js";

async function exportar(id, acao) {
  const { exportarDocumento } = await import("../export/exportar.js");
  await exportarDocumento(id, { acao });
}

let raiz = null;
let pararDeOuvir = null;

const ABAS = [
  { id: "recentes", rotulo: "Recentes", icone: "clock" },
  { id: "favoritos", rotulo: "Favoritos", icone: "star" },
  { id: "pastas", rotulo: "Pastas", icone: "folder" }
];

export function montarHome() {
  estado.tela = "home";
  estado.docAbertoId = null;
  const app = document.getElementById("app");
  app.innerHTML = `
    <main id="home" class="area-segura flex-1 flex flex-col max-w-2xl w-full mx-auto px-4 pb-6">
      <header class="flex items-center justify-between gap-2 pt-4 pb-3">
        <div class="flex items-center gap-3 min-w-0">
          <div class="w-11 h-11 shrink-0 rounded-2xl bg-gradient-to-br from-blue-600 via-indigo-600 to-violet-600
                      flex items-center justify-center text-white shadow-lg shadow-blue-600/25">
            <i data-lucide="layers" class="w-6 h-6"></i>
          </div>
          <div class="min-w-0">
            <h1 class="text-xl font-bold leading-none">DocStudio
              <span class="ml-1 px-1.5 py-0.5 text-[10px] font-bold rounded-md bg-blue-100 text-blue-700
                           dark:bg-blue-900/60 dark:text-blue-300 align-middle">PRO</span></h1>
            <p class="text-xs texto-suave mt-1 flex items-center gap-1">
              <i data-lucide="shield-check" class="w-3.5 h-3.5 text-emerald-500"></i> Tudo fica no seu aparelho
            </p>
          </div>
        </div>
        <button id="btn-aparencia" type="button" aria-label="Aparência" class="toque rounded-xl superficie">
          <i data-lucide="palette" class="w-5 h-5"></i>
        </button>
      </header>

      <label class="relative block mb-3">
        <span class="sr-only">Buscar na biblioteca</span>
        <i data-lucide="search" class="w-4 h-4 texto-suave absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none"></i>
        <input id="busca-biblioteca" type="search" inputmode="search" placeholder="Buscar documentos..."
               value="${escapeHtml(estado.home.busca)}"
               class="w-full min-h-[48px] pl-11 pr-4 rounded-2xl superficie text-base focus:outline-none
                      focus:ring-2 focus:ring-blue-500" />
      </label>

      <button id="btn-abrir-arquivo" type="button"
              class="w-full min-h-[56px] mb-3 inline-flex items-center justify-center gap-2 rounded-2xl bg-blue-600
                     hover:bg-blue-700 active:bg-blue-800 text-white font-semibold shadow-lg shadow-blue-600/25 transition">
        <i data-lucide="folder-open" class="w-5 h-5"></i> Abrir arquivo do celular
      </button>

      <div class="grid grid-cols-2 gap-3 mb-5">
        <button id="btn-novo-doc" type="button" class="flex items-center gap-3 p-3 min-h-[60px] rounded-2xl superficie
                text-left active:scale-[0.98] transition">
          <span class="w-10 h-10 shrink-0 rounded-xl ${ESTILO_GRUPO.texto.classe} flex items-center justify-center">
            <i data-lucide="file-plus-2" class="w-5 h-5"></i></span>
          <span class="min-w-0"><span class="block text-sm font-bold truncate">Novo documento</span>
            <span class="block text-[11px] texto-suave truncate">Texto formatado</span></span>
        </button>
        <button id="btn-nova-planilha" type="button" class="flex items-center gap-3 p-3 min-h-[60px] rounded-2xl superficie
                text-left active:scale-[0.98] transition">
          <span class="w-10 h-10 shrink-0 rounded-xl ${ESTILO_GRUPO.planilha.classe} flex items-center justify-center">
            <i data-lucide="table-2" class="w-5 h-5"></i></span>
          <span class="min-w-0"><span class="block text-sm font-bold truncate">Nova planilha</span>
            <span class="block text-[11px] texto-suave truncate">Tabela / Excel</span></span>
        </button>
      </div>

      <nav id="abas-home" role="tablist" class="grid grid-cols-3 gap-1 p-1 rounded-2xl superficie mb-3"></nav>
      <div class="flex items-center justify-between gap-2 mb-2 min-h-[32px]">
        <p id="titulo-lista" class="text-xs font-bold uppercase tracking-wider texto-suave truncate"></p>
        <select id="ordem-lista" aria-label="Ordenar"
                class="text-xs font-medium bg-transparent texto-suave rounded-lg px-1 py-1 focus:outline-none">
          <option value="abertoEm">Abertos por último</option>
          <option value="nome">Nome (A–Z)</option>
          <option value="tamanho">Maiores primeiro</option>
        </select>
      </div>
      <section id="lista-home" class="flex flex-col gap-2.5" aria-live="polite"></section>
      <p id="rodape-espaco" class="mt-6 text-center text-[11px] texto-suave"></p>
    </main>`;
  raiz = app.querySelector("#home");
  raiz.querySelector("#ordem-lista").value = estado.home.ordem;
  desenharIcones(raiz);
  ligarEventos();
  desenharAbas();
  atualizarLista();
  atualizarRodape();

  if (pararDeOuvir) pararDeOuvir();
  const recarregar = debounce(() => {
    if (estado.tela === "home") {
      atualizarLista();
      atualizarRodape();
    }
  }, 120);
  pararDeOuvir = ouvir("biblioteca:mudou", recarregar);
}

function ligarEventos() {
  raiz.querySelector("#btn-abrir-arquivo").addEventListener("click", importarPeloSeletor);
  raiz.querySelector("#btn-novo-doc").addEventListener("click", async () => {
    const id = await criarDocumentoNovo("documento");
    await abrirEditor(id);
  });
  raiz.querySelector("#btn-nova-planilha").addEventListener("click", async () => {
    const id = await criarDocumentoNovo("planilha");
    await abrirEditor(id);
  });
  raiz.querySelector("#btn-aparencia").addEventListener("click", () => abrirPainelLeitura(null));

  const buscar = debounce((valor) => {
    estado.home.busca = valor;
    atualizarLista();
  }, 200);
  raiz.querySelector("#busca-biblioteca").addEventListener("input", (e) => buscar(e.target.value));

  raiz.querySelector("#ordem-lista").addEventListener("change", (e) => {
    estado.home.ordem = e.target.value;
    atualizarLista();
  });

  // Um ouvinte só para todos os cartões (a lista é redesenhada várias vezes)
  raiz.querySelector("#lista-home").addEventListener("click", aoClicarNaLista);
}

function desenharAbas() {
  const nav = raiz.querySelector("#abas-home");
  nav.innerHTML = ABAS.map((aba) => {
    const ativa = estado.home.aba === aba.id;
    return `
      <button type="button" role="tab" aria-selected="${ativa}" data-aba="${aba.id}"
              class="min-h-[44px] rounded-xl text-sm font-semibold inline-flex items-center justify-center gap-1.5
                     transition ${ativa ? "bg-blue-600 text-white shadow" : "texto-suave"}">
        <i data-lucide="${aba.icone}" class="w-4 h-4"></i>${aba.rotulo}
      </button>`;
  }).join("");
  desenharIcones(nav);
  nav.querySelectorAll("[data-aba]").forEach((botao) => {
    botao.addEventListener("click", () => {
      estado.home.aba = botao.dataset.aba;
      estado.home.pastaId = null;
      desenharAbas();
      atualizarLista();
    });
  });
}

// ---------------------------------------------------------------------------------------------------------------
// LISTA
// ---------------------------------------------------------------------------------------------------------------

function cartaoDocumento(doc) {
  const estilo = ESTILO_GRUPO[doc.grupo] || ESTILO_GRUPO.texto;
  const pct = Math.round((doc.progresso || 0) * 100);
  const pagina = doc.paginasTotal ? ` • pág. ${doc.paginaAtual || 1}/${doc.paginasTotal}` : "";
  const tamanho = doc.tamanho ? ` • ${formatarTamanho(doc.tamanho)}` : "";
  const barra = pct > 0
    ? `<div class="mt-1.5 flex items-center gap-2">
         <div class="flex-1 h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
           <div class="h-full rounded-full ${pct >= 100 ? "bg-emerald-500" : "bg-blue-600"}" style="width:${pct}%"></div>
         </div>
         <span class="text-[10px] font-semibold texto-suave tabular-nums">${pct}%</span>
       </div>`
    : "";
  return `
    <article class="superficie rounded-2xl flex items-center gap-1 pl-3 pr-1 py-2 shadow-sm" data-id="${doc.id}">
      <button type="button" data-acao="abrir" class="flex items-center gap-3 min-w-0 flex-1 min-h-[52px] text-left">
        <span class="w-11 h-11 shrink-0 rounded-xl ${estilo.classe} flex items-center justify-center">
          <i data-lucide="${estilo.icone}" class="w-5 h-5"></i>
        </span>
        <span class="min-w-0 flex-1">
          <span class="block text-sm font-semibold truncate">${escapeHtml(doc.nome)}</span>
          <span class="block text-[11px] texto-suave truncate">
            ${escapeHtml(doc.rotulo)}${tamanho} • ${formatarDataRelativa(doc.abertoEm)}${pagina}
          </span>
          ${barra}
        </span>
      </button>
      <button type="button" data-acao="favorito" aria-label="${doc.favorito ? "Tirar dos favoritos" : "Favoritar"}"
              aria-pressed="${Boolean(doc.favorito)}"
              class="toque rounded-xl ${doc.favorito ? "text-amber-500" : "texto-suave"}">
        <i data-lucide="star" class="w-5 h-5 ${doc.favorito ? "fill-current" : ""}"></i>
      </button>
      <button type="button" data-acao="menu" aria-label="Mais opções" class="toque rounded-xl texto-suave">
        <i data-lucide="ellipsis-vertical" class="w-5 h-5"></i>
      </button>
    </article>`;
}

function estadoVazio(icone, titulo, texto) {
  return `
    <div class="superficie rounded-2xl p-8 text-center">
      <i data-lucide="${icone}" class="w-8 h-8 mx-auto mb-2 texto-suave"></i>
      <p class="text-sm font-semibold mb-1">${escapeHtml(titulo)}</p>
      <p class="text-xs texto-suave">${escapeHtml(texto)}</p>
    </div>`;
}

function cartaoPasta(pasta) {
  return `
    <article class="superficie rounded-2xl flex items-center gap-1 pl-3 pr-1 py-2" data-pasta="${pasta.id}">
      <button type="button" data-acao="abrir-pasta" class="flex items-center gap-3 min-w-0 flex-1 min-h-[52px] text-left">
        <span class="w-11 h-11 shrink-0 rounded-xl flex items-center justify-center text-white"
              style="background:${escapeHtml(pasta.cor)}">
          <i data-lucide="folder" class="w-5 h-5"></i>
        </span>
        <span class="min-w-0 flex-1">
          <span class="block text-sm font-semibold truncate">${escapeHtml(pasta.nome)}</span>
          <span class="block text-[11px] texto-suave">${pasta.quantidade} documento(s)</span>
        </span>
      </button>
      <button type="button" data-acao="menu-pasta" aria-label="Opções da pasta" class="toque rounded-xl texto-suave">
        <i data-lucide="ellipsis-vertical" class="w-5 h-5"></i>
      </button>
    </article>`;
}

async function atualizarLista() {
  if (!raiz) return;
  const lista = raiz.querySelector("#lista-home");
  const titulo = raiz.querySelector("#titulo-lista");
  const ordem = raiz.querySelector("#ordem-lista");
  const { aba, pastaId, busca } = estado.home;
  const buscando = Boolean(busca.trim());

  // Aba Pastas sem pasta aberta (e sem busca): mostra as pastas
  if (aba === "pastas" && pastaId === null && !buscando) {
    ordem.classList.add("invisible");
    const pastas = await listarPastas();
    titulo.textContent = `${pastas.length} pasta(s)`;
    lista.innerHTML = `
      <button type="button" data-acao="nova-pasta"
              class="min-h-[52px] rounded-2xl border-2 border-dashed border-slate-300 dark:border-slate-700 texto-suave
                     font-semibold text-sm inline-flex items-center justify-center gap-2">
        <i data-lucide="folder-plus" class="w-5 h-5"></i> Nova pasta
      </button>
      ${pastas.length ? pastas.map(cartaoPasta).join("")
        : estadoVazio("folder", "Nenhuma pasta ainda", "Crie pastas para separar livros, trabalho, estudos...")}`;
    desenharIcones(lista);
    return;
  }

  ordem.classList.remove("invisible");
  const docs = await listarDocumentos({
    aba: buscando ? "recentes" : aba,
    pastaId: buscando ? null : pastaId,
    busca,
    ordem: estado.home.ordem
  });

  let cabecalho = "";
  if (buscando) {
    titulo.textContent = `${docs.length} resultado(s) para "${busca.trim()}"`;
  } else if (aba === "pastas") {
    const pasta = await obterPasta(pastaId);
    titulo.textContent = "";
    cabecalho = `
      <div class="flex items-center gap-2 mb-1">
        <button type="button" data-acao="voltar-pastas" aria-label="Voltar para as pastas" class="toque rounded-xl superficie">
          <i data-lucide="arrow-left" class="w-5 h-5"></i>
        </button>
        <span class="w-3 h-3 rounded-full shrink-0" style="background:${escapeHtml(pasta ? pasta.cor : "#64748b")}"></span>
        <p class="text-sm font-bold truncate flex-1">${escapeHtml(pasta ? pasta.nome : "Pasta")}</p>
        <button type="button" data-acao="menu-pasta" data-pasta-id="${pastaId}" aria-label="Opções da pasta"
                class="toque rounded-xl texto-suave"><i data-lucide="ellipsis-vertical" class="w-5 h-5"></i></button>
      </div>`;
  } else {
    titulo.textContent = aba === "favoritos" ? `${docs.length} favorito(s)` : `${docs.length} documento(s)`;
  }

  let corpo;
  if (docs.length) {
    corpo = docs.map(cartaoDocumento).join("");
  } else if (buscando) {
    corpo = estadoVazio("search", "Nada encontrado", "Tente outra palavra ou parte do nome.");
  } else if (aba === "favoritos") {
    corpo = estadoVazio("star", "Nenhum favorito", "Toque na estrela de um documento para ele aparecer aqui.");
  } else if (aba === "pastas") {
    corpo = estadoVazio("folder-open", "Pasta vazia", "No menu ⋮ de um documento, escolha \"Mover para pasta\".");
  } else {
    corpo = estadoVazio("book-open", "Sua biblioteca está vazia",
      "Abra um arquivo do celular ou crie um documento. PDF, EPUB, Word, Excel, TXT, Markdown e mais.");
  }
  lista.innerHTML = cabecalho + corpo;
  desenharIcones(lista);
}

async function atualizarRodape() {
  if (!raiz) return;
  const rodape = raiz.querySelector("#rodape-espaco");
  const [espaco, total] = await Promise.all([espacoUsado(), contarDocumentos()]);
  rodape.textContent = espaco
    ? `${total} documento(s) • ${formatarTamanho(espaco.usado)} usados de ${formatarTamanho(espaco.total)} disponíveis`
    : `${total} documento(s)`;
}

// ---------------------------------------------------------------------------------------------------------------
// AÇÕES
// ---------------------------------------------------------------------------------------------------------------

async function aoClicarNaLista(e) {
  const botao = e.target.closest("[data-acao]");
  if (!botao) return;
  const acao = botao.dataset.acao;
  const cartao = botao.closest("[data-id]");
  const cartaoPastaEl = botao.closest("[data-pasta]");
  const id = cartao ? cartao.dataset.id : null;

  if (acao === "abrir" && id) {
    await abrirNoModoCerto(id);
  } else if (acao === "favorito" && id) {
    const ficou = await alternarFavorito(id);
    mostrarToast(ficou ? "Adicionado aos favoritos" : "Removido dos favoritos", "info", 1600);
  } else if (acao === "menu" && id) {
    await abrirMenuDocumento(id);
  } else if (acao === "nova-pasta") {
    const nome = await pedirTexto({ titulo: "Nova pasta", rotulo: "Nome da pasta", textoOk: "Criar" });
    if (nome) {
      await criarPasta(nome);
      mostrarToast("Pasta criada", "sucesso");
    }
  } else if (acao === "abrir-pasta" && cartaoPastaEl) {
    estado.home.pastaId = Number(cartaoPastaEl.dataset.pasta);
    atualizarLista();
  } else if (acao === "voltar-pastas") {
    estado.home.pastaId = null;
    atualizarLista();
  } else if (acao === "menu-pasta") {
    const pastaId = Number(botao.dataset.pastaId || (cartaoPastaEl && cartaoPastaEl.dataset.pasta));
    if (pastaId) await abrirMenuPasta(pastaId);
  }
}

async function abrirMenuDocumento(id) {
  const doc = await obterDocumento(id);
  if (!doc) return;
  const abrirEditar = podeEditar(doc)
    ? [
      { icone: "book-open", rotulo: "Ler (modo leitura)", acao: () => abrirDocumento(id) },
      { icone: "square-pen", rotulo: doc.grupo === "planilha" ? "Editar planilha" : "Editar documento", acao: () => abrirEditor(id) }
    ]
    : [{ icone: "book-open", rotulo: "Abrir", acao: () => abrirDocumento(id) }];
  menuAcoes({
    titulo: doc.nome,
    itens: [
      ...abrirEditar,
      {
        icone: "pencil", rotulo: "Renomear",
        acao: async () => {
          const nome = await pedirTexto({
            titulo: "Renomear", rotulo: "Novo nome", valor: doc.nome, selecionarSemExtensao: true
          });
          if (nome && nome !== doc.nome) {
            await renomearDocumento(id, nome);
            mostrarToast("Nome alterado", "sucesso");
          }
        }
      },
      {
        icone: "star", rotulo: doc.favorito ? "Tirar dos favoritos" : "Adicionar aos favoritos",
        acao: () => alternarFavorito(id)
      },
      { icone: "folder-input", rotulo: "Mover para pasta", acao: () => escolherPastaPara(id, doc.pastaId) },
      { icone: "share-2", rotulo: "Compartilhar...", acao: () => exportar(id, "compartilhar") },
      { icone: "file-down", rotulo: "Exportar / salvar em Documentos...", acao: () => exportar(id, "salvar") },
      {
        icone: "trash-2", rotulo: "Excluir da biblioteca", perigo: true,
        acao: async () => {
          const ok = await confirmar({
            titulo: "Excluir documento?",
            mensagem: `"${doc.nome}" sai da biblioteca junto com o progresso, marcadores e anotações. ` +
              "O arquivo original no celular (se existir) não é apagado.",
            textoOk: "Excluir",
            perigo: true
          });
          if (ok) {
            await excluirDocumento(id);
            mostrarToast("Documento excluído", "info");
          }
        }
      }
    ]
  });
}

async function escolherPastaPara(docId, pastaAtual) {
  const pastas = await listarPastas();
  const corpo = document.createElement("div");
  corpo.className = "flex flex-col gap-1";
  const opcao = (id, nome, cor) => `
    <button type="button" data-destino="${id}"
            class="flex items-center gap-3 min-h-[52px] px-3 rounded-2xl text-left font-medium
                   hover:bg-slate-100 dark:hover:bg-slate-800 ${Number(pastaAtual) === id ? "ring-2 ring-blue-500" : ""}">
      <span class="w-3.5 h-3.5 rounded-full shrink-0" style="background:${cor}"></span>
      <span class="flex-1 truncate">${escapeHtml(nome)}</span>
      ${Number(pastaAtual) === id ? '<i data-lucide="check" class="w-5 h-5 text-blue-600"></i>' : ""}
    </button>`;
  corpo.innerHTML = opcao(0, "Sem pasta", "#94a3b8") +
    pastas.map((p) => opcao(p.id, p.nome, escapeHtml(p.cor))).join("") +
    `<button type="button" data-destino="nova" class="flex items-center gap-3 min-h-[52px] px-3 rounded-2xl
            text-left font-semibold text-blue-600"><i data-lucide="folder-plus" class="w-5 h-5"></i> Criar pasta nova</button>`;
  const folha = abrirFolha({ titulo: "Mover para pasta", corpo });
  desenharIcones(corpo);
  corpo.addEventListener("click", async (e) => {
    const botao = e.target.closest("[data-destino]");
    if (!botao) return;
    folha.fechar();
    let destino = botao.dataset.destino;
    if (destino === "nova") {
      await new Promise((r) => setTimeout(r, 210));
      const nome = await pedirTexto({ titulo: "Nova pasta", rotulo: "Nome da pasta", textoOk: "Criar e mover" });
      if (!nome) return;
      destino = await criarPasta(nome);
    }
    await moverParaPasta(docId, Number(destino));
    mostrarToast(Number(destino) ? "Movido para a pasta" : "Tirado da pasta", "sucesso");
  });
}

async function abrirMenuPasta(pastaId) {
  const pasta = await obterPasta(pastaId);
  if (!pasta) return;
  menuAcoes({
    titulo: pasta.nome,
    itens: [
      {
        icone: "pencil", rotulo: "Renomear pasta",
        acao: async () => {
          const nome = await pedirTexto({ titulo: "Renomear pasta", valor: pasta.nome });
          if (nome) await renomearPasta(pastaId, nome);
        }
      },
      { icone: "palette", rotulo: "Trocar cor", acao: () => escolherCorPasta(pasta) },
      {
        icone: "trash-2", rotulo: "Excluir pasta", perigo: true,
        acao: async () => {
          const ok = await confirmar({
            titulo: "Excluir pasta?",
            mensagem: `A pasta "${pasta.nome}" será apagada. Os documentos dela continuam na biblioteca, sem pasta.`,
            textoOk: "Excluir pasta",
            perigo: true
          });
          if (ok) {
            await excluirPasta(pastaId);
            estado.home.pastaId = null;
            mostrarToast("Pasta excluída", "info");
          }
        }
      }
    ]
  });
}

function escolherCorPasta(pasta) {
  const corpo = document.createElement("div");
  corpo.className = "grid grid-cols-4 gap-3";
  corpo.innerHTML = CORES_PASTA.map((cor) => `
    <button type="button" data-cor="${cor}" aria-label="Cor ${cor}"
            class="h-14 rounded-2xl ${cor === pasta.cor ? "ring-4 ring-offset-2 ring-blue-500" : ""}"
            style="background:${cor}"></button>`).join("");
  const folha = abrirFolha({ titulo: "Cor da pasta", corpo });
  corpo.addEventListener("click", async (e) => {
    const botao = e.target.closest("[data-cor]");
    if (!botao) return;
    await db.pastas.update(pasta.id, { cor: botao.dataset.cor });
    folha.fechar();
    if (estado.tela === "home") atualizarLista();
  });
}
