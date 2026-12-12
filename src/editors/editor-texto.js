// Editor de texto (TipTap): títulos, negrito, itálico, sublinhado, tachado, marca-texto, cor, listas, tarefas,
// alinhamento, links, imagens do aparelho, tabelas, citação, código, linha. Salva sozinho no banco.
// A barra de ferramentas fica em cima do teclado do celular e não tira o foco do texto ao ser tocada.
import "../styles/editor.css";
import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import Highlight from "@tiptap/extension-highlight";
import TextAlign from "@tiptap/extension-text-align";
import { TextStyle, Color } from "@tiptap/extension-text-style";
import { TableKit } from "@tiptap/extension-table";
import Image from "@tiptap/extension-image";
import { TaskList, TaskItem } from "@tiptap/extension-list";
import { Placeholder, CharacterCount } from "@tiptap/extensions";
import { estado, emitir, ouvir } from "../core/estado.js";
import { empilharVoltar } from "../core/plataforma.js";
import { desenharIcones } from "../core/icones.js";
import { escapeHtml, extensaoDe } from "../core/util.js";
import { obterDocumento, salvarConteudoEditado, renomearDocumento, marcarAberto } from "../storage/banco.js";
import { criarAutoSave } from "../storage/autosave.js";
import { menuAcoes, pedirTexto, abrirFolha } from "../ui/modais.js";
import { mostrarToast } from "../ui/toast.js";

let sessao = null;

const CORES_MARCA = [
  { nome: "Amarelo", cor: "#fde047" },
  { nome: "Verde", cor: "#86efac" },
  { nome: "Azul", cor: "#93c5fd" },
  { nome: "Rosa", cor: "#f9a8d4" },
  { nome: "Laranja", cor: "#fdba74" }
];
const CORES_TEXTO = [
  { nome: "Vermelho", cor: "#dc2626" },
  { nome: "Laranja", cor: "#ea580c" },
  { nome: "Verde", cor: "#16a34a" },
  { nome: "Azul", cor: "#2563eb" },
  { nome: "Roxo", cor: "#7c3aed" },
  { nome: "Cinza", cor: "#64748b" }
];

// ---------------------------------------------------------------------------------------------------------------
// BARRA DE FERRAMENTAS
// ---------------------------------------------------------------------------------------------------------------

/** Cada item: id, ícone, rótulo, o que faz e quando fica "aceso". "painel" abre opções em cima da barra. */
function itensDaBarra() {
  return [
    { id: "desfazer", icone: "undo-2", rotulo: "Desfazer", acao: (e) => e.chain().focus().undo().run(),
      desligado: (e) => !e.can().undo() },
    { id: "refazer", icone: "redo-2", rotulo: "Refazer", acao: (e) => e.chain().focus().redo().run(),
      desligado: (e) => !e.can().redo() },
    { separador: true },
    { id: "estilo", icone: "pilcrow", rotulo: "Estilo do parágrafo", painel: "estilo",
      ativo: (e) => e.isActive("heading") },
    { id: "negrito", icone: "bold", rotulo: "Negrito", acao: (e) => e.chain().focus().toggleBold().run(),
      ativo: (e) => e.isActive("bold") },
    { id: "italico", icone: "italic", rotulo: "Itálico", acao: (e) => e.chain().focus().toggleItalic().run(),
      ativo: (e) => e.isActive("italic") },
    { id: "sublinhado", icone: "underline", rotulo: "Sublinhado", acao: (e) => e.chain().focus().toggleUnderline().run(),
      ativo: (e) => e.isActive("underline") },
    { id: "tachado", icone: "strikethrough", rotulo: "Tachado", acao: (e) => e.chain().focus().toggleStrike().run(),
      ativo: (e) => e.isActive("strike") },
    { id: "marca", icone: "highlighter", rotulo: "Marca-texto", painel: "marca", ativo: (e) => e.isActive("highlight") },
    { id: "cor", icone: "baseline", rotulo: "Cor do texto", painel: "cor",
      ativo: (e) => Boolean(e.getAttributes("textStyle").color) },
    { separador: true },
    { id: "lista", icone: "list", rotulo: "Lista com marcadores", acao: (e) => e.chain().focus().toggleBulletList().run(),
      ativo: (e) => e.isActive("bulletList") },
    { id: "numerada", icone: "list-ordered", rotulo: "Lista numerada", acao: (e) => e.chain().focus().toggleOrderedList().run(),
      ativo: (e) => e.isActive("orderedList") },
    { id: "tarefas", icone: "list-todo", rotulo: "Lista de tarefas", acao: (e) => e.chain().focus().toggleTaskList().run(),
      ativo: (e) => e.isActive("taskList") },
    { id: "alinhar", icone: "align-left", rotulo: "Alinhamento", painel: "alinhar",
      ativo: (e) => ["center", "right", "justify"].some((a) => e.isActive({ textAlign: a })) },
    { separador: true },
    { id: "link", icone: "link", rotulo: "Link", acao: (e) => editarLink(e), ativo: (e) => e.isActive("link") },
    { id: "imagem", icone: "image-plus", rotulo: "Imagem do aparelho", acao: (e) => inserirImagem(e) },
    { id: "tabela", icone: "table-2", rotulo: "Tabela", painel: "tabela", ativo: (e) => e.isActive("table") },
    { id: "citacao", icone: "quote", rotulo: "Citação", acao: (e) => e.chain().focus().toggleBlockquote().run(),
      ativo: (e) => e.isActive("blockquote") },
    { id: "codigo", icone: "square-code", rotulo: "Bloco de código", acao: (e) => e.chain().focus().toggleCodeBlock().run(),
      ativo: (e) => e.isActive("codeBlock") },
    { id: "linha", icone: "separator-horizontal", rotulo: "Linha divisória",
      acao: (e) => e.chain().focus().setHorizontalRule().run() },
    { id: "limpar", icone: "remove-formatting", rotulo: "Limpar formatação",
      acao: (e) => e.chain().focus().unsetAllMarks().clearNodes().run() }
  ];
}

function botaoPainel(acao, conteudo, rotulo, { ativo = false, estilo = "", classe = "" } = {}) {
  return `<button type="button" data-painel-acao="${acao}" aria-label="${escapeHtml(rotulo)}" title="${escapeHtml(rotulo)}"
    aria-pressed="${ativo}" class="botao-painel ${classe}" ${estilo ? `style="${estilo}"` : ""}>${conteudo}</button>`;
}

/** Conteúdo de cada painel (as opções que aparecem em cima da barra). */
function montarPainel(tipo, e) {
  if (tipo === "estilo") {
    const opcoes = [
      ["p", "Texto", !e.isActive("heading") && !e.isActive("blockquote") && !e.isActive("codeBlock")],
      ["h1", "Título 1", e.isActive("heading", { level: 1 })],
      ["h2", "Título 2", e.isActive("heading", { level: 2 })],
      ["h3", "Título 3", e.isActive("heading", { level: 3 })]
    ];
    return opcoes.map(([v, r, a]) => botaoPainel(`estilo:${v}`, `<span class="rotulo-${v}">${r}</span>`, r,
      { ativo: a, classe: "largo" })).join("");
  }
  if (tipo === "marca") {
    return CORES_MARCA.map((c) => botaoPainel(`marca:${c.cor}`, "", `Marca-texto ${c.nome}`,
      { ativo: e.isActive("highlight", { color: c.cor }), estilo: `background:${c.cor}`, classe: "bolinha" })).join("") +
      botaoPainel("marca:nenhuma", '<i data-lucide="eraser" class="w-5 h-5"></i>', "Tirar marca-texto");
  }
  if (tipo === "cor") {
    const atual = e.getAttributes("textStyle").color;
    return botaoPainel("cor:padrao", '<span class="letra-cor">A</span>', "Cor normal", { ativo: !atual }) +
      CORES_TEXTO.map((c) => botaoPainel(`cor:${c.cor}`, `<span class="letra-cor" style="color:${c.cor}">A</span>`,
        `Texto ${c.nome}`, { ativo: atual === c.cor })).join("");
  }
  if (tipo === "alinhar") {
    return [
      ["left", "align-left", "À esquerda"],
      ["center", "align-center", "Centralizado"],
      ["right", "align-right", "À direita"],
      ["justify", "align-justify", "Justificado"]
    ].map(([v, icone, r]) => botaoPainel(`alinhar:${v}`, `<i data-lucide="${icone}" class="w-5 h-5"></i>`, r,
      { ativo: e.isActive({ textAlign: v }) })).join("");
  }
  if (tipo === "tabela") {
    if (!e.isActive("table")) {
      return [[2, 2], [3, 3], [4, 3], [3, 5]].map(([c, l]) => botaoPainel(`tabela:nova:${l}:${c}`,
        `<span class="text-xs font-semibold">${c}×${l}</span>`, `Tabela com ${c} colunas e ${l} linhas`,
        { classe: "largo" })).join("");
    }
    const op = (acao, texto) => botaoPainel(`tabela:${acao}`, `<span class="text-xs font-semibold">${texto}</span>`, texto,
      { classe: "largo" });
    return op("linhaAntes", "+ Linha acima") + op("linhaDepois", "+ Linha abaixo") + op("colunaAntes", "+ Coluna à esq.") +
      op("colunaDepois", "+ Coluna à dir.") + op("juntar", "Juntar / separar") + op("cabecalho", "Cabeçalho") +
      op("tirarLinha", "− Linha") + op("tirarColuna", "− Coluna") + op("tirarTabela", "Excluir tabela");
  }
  return "";
}

function executarPainel(acaoCompleta, e) {
  const [grupo, valor, ...resto] = acaoCompleta.split(":");
  const c = e.chain().focus();
  if (grupo === "estilo") {
    if (valor === "p") c.setParagraph().run();
    else c.toggleHeading({ level: Number(valor.slice(1)) }).run();
  } else if (grupo === "marca") {
    if (valor === "nenhuma") c.unsetHighlight().run();
    else c.toggleHighlight({ color: `${valor}${resto.length ? ":" + resto.join(":") : ""}` }).run();
  } else if (grupo === "cor") {
    if (valor === "padrao") c.unsetColor().run();
    else c.setColor(valor).run();
  } else if (grupo === "alinhar") {
    c.setTextAlign(valor).run();
  } else if (grupo === "tabela") {
    const acoes = {
      nova: () => c.insertTable({ rows: Number(resto[0]), cols: Number(resto[1]), withHeaderRow: true }).run(),
      linhaAntes: () => c.addRowBefore().run(),
      linhaDepois: () => c.addRowAfter().run(),
      colunaAntes: () => c.addColumnBefore().run(),
      colunaDepois: () => c.addColumnAfter().run(),
      juntar: () => c.mergeOrSplit().run(),
      cabecalho: () => c.toggleHeaderRow().run(),
      tirarLinha: () => c.deleteRow().run(),
      tirarColuna: () => c.deleteColumn().run(),
      tirarTabela: () => c.deleteTable().run()
    };
    if (acoes[valor]) acoes[valor]();
    return valor !== "nova"; // operações de tabela: painel continua aberto para várias seguidas
  }
  return false;
}

// ---------------------------------------------------------------------------------------------------------------
// LINK E IMAGEM
// ---------------------------------------------------------------------------------------------------------------

async function editarLink(editor) {
  const atual = editor.getAttributes("link").href || "";
  const resposta = await pedirTexto({
    titulo: atual ? "Editar link" : "Inserir link",
    rotulo: "Endereço (deixe vazio para tirar o link)",
    valor: atual || "https://",
    textoOk: "Aplicar"
  });
  if (resposta === null) return;
  const url = resposta.trim();
  if (!url || url === "https://") {
    editor.chain().focus().extendMarkRange("link").unsetLink().run();
    return;
  }
  const href = /^(https?:|mailto:|tel:)/i.test(url) ? url : `https://${url}`;
  if (editor.state.selection.empty && !editor.isActive("link")) {
    editor.chain().focus().insertContent({ type: "text", text: url, marks: [{ type: "link", attrs: { href } }] }).run();
  } else {
    editor.chain().focus().extendMarkRange("link").setLink({ href }).run();
  }
}

/** Foto grande do celular (12 MP) vira JPEG de até 1600 px: o documento continua leve. */
function reduzirImagem(arquivo) {
  return new Promise((resolver, rejeitar) => {
    const leitor = new FileReader();
    leitor.onerror = () => rejeitar(leitor.error);
    leitor.onload = () => {
      const original = String(leitor.result);
      const pequena = arquivo.size < 400 * 1024 && /png|gif|webp|svg/.test(arquivo.type);
      if (pequena) {
        resolver(original);
        return;
      }
      const img = new window.Image();
      img.onerror = () => rejeitar(new Error("Imagem inválida"));
      img.onload = () => {
        const MAX = 1600;
        const escala = Math.min(1, MAX / Math.max(img.naturalWidth, img.naturalHeight));
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(img.naturalWidth * escala);
        canvas.height = Math.round(img.naturalHeight * escala);
        const ctx = canvas.getContext("2d");
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolver(canvas.toDataURL("image/jpeg", 0.85));
      };
      img.src = original;
    };
    leitor.readAsDataURL(arquivo);
  });
}

function inserirImagem(editor) {
  const entrada = document.createElement("input");
  entrada.type = "file";
  entrada.accept = "image/*";
  entrada.style.display = "none";
  entrada.addEventListener("change", async () => {
    const arquivo = entrada.files && entrada.files[0];
    entrada.remove();
    if (!arquivo) return;
    try {
      const src = await reduzirImagem(arquivo);
      editor.chain().focus().setImage({ src, alt: arquivo.name.replace(/\.[^.]+$/, "") }).run();
    } catch (erro) {
      console.error("Imagem:", erro);
      mostrarToast("Não deu para usar essa imagem", "erro");
    }
  });
  document.body.appendChild(entrada);
  entrada.click();
}

// ---------------------------------------------------------------------------------------------------------------
// TELA
// ---------------------------------------------------------------------------------------------------------------

function montarTela(doc) {
  const app = document.getElementById("app");
  app.innerHTML = `
    <div id="editor-texto" class="tela-editor">
      <header class="editor-topo">
        <div class="max-w-4xl mx-auto px-1 h-14 flex items-center gap-0.5">
          <button type="button" data-acao="voltar" aria-label="Voltar para a biblioteca" class="toque rounded-xl">
            <i data-lucide="arrow-left" class="w-5 h-5"></i></button>
          <button type="button" data-acao="renomear" class="min-w-0 flex-1 text-left px-1 min-h-[44px]" aria-label="Renomear">
            <span data-nome class="block text-sm font-bold truncate">${escapeHtml(doc.nome)}</span>
            <span data-status class="block text-[11px] texto-suave truncate">Salvo</span>
          </button>
          <button type="button" data-acao="ler" aria-label="Ver em modo leitura" title="Modo leitura" class="toque rounded-xl">
            <i data-lucide="book-open" class="w-5 h-5"></i></button>
          <button type="button" data-acao="menu" aria-label="Mais opções" class="toque rounded-xl">
            <i data-lucide="ellipsis-vertical" class="w-5 h-5"></i></button>
        </div>
      </header>
      <div class="editor-rolagem" data-rolagem>
        <div class="editor-folha" data-folha></div>
      </div>
      <div class="editor-painel no-scrollbar" data-painel role="toolbar" hidden></div>
      <nav class="editor-ferramentas no-scrollbar" data-ferramentas role="toolbar" aria-label="Formatação"></nav>
    </div>`;
  return app.querySelector("#editor-texto");
}

function desenharBarra(s) {
  const nav = s.raiz.querySelector("[data-ferramentas]");
  nav.innerHTML = s.itens.map((item, i) => (item.separador
    ? '<span class="separador-barra" aria-hidden="true"></span>'
    : `<button type="button" data-item="${i}" aria-label="${escapeHtml(item.rotulo)}" title="${escapeHtml(item.rotulo)}"
         class="botao-barra"${item.painel ? ' aria-haspopup="true"' : ""}>
         <i data-lucide="${item.icone}" class="w-5 h-5"></i></button>`)).join("");
  desenharIcones(nav);
}

function atualizarBarra(s) {
  const e = s.editor;
  if (!e || e.isDestroyed) return;
  s.raiz.querySelectorAll("[data-item]").forEach((botao) => {
    const item = s.itens[Number(botao.dataset.item)];
    const ativo = item.ativo ? item.ativo(e) : false;
    botao.setAttribute("aria-pressed", String(Boolean(ativo || (item.painel && item.painel === s.painelAberto))));
    botao.disabled = item.desligado ? item.desligado(e) : false;
  });
  if (s.painelAberto) {
    s.raiz.querySelector("[data-painel]").innerHTML = montarPainel(s.painelAberto, e);
    desenharIcones(s.raiz.querySelector("[data-painel]"));
  }
}

function abrirPainel(s, tipo) {
  const painel = s.raiz.querySelector("[data-painel]");
  if (s.painelAberto === tipo || !tipo) {
    s.painelAberto = null;
    painel.hidden = true;
    if (s.tirarPainelDoVoltar) s.tirarPainelDoVoltar();
    s.tirarPainelDoVoltar = null;
    atualizarBarra(s);
    return;
  }
  s.painelAberto = tipo;
  painel.hidden = false;
  if (!s.tirarPainelDoVoltar) s.tirarPainelDoVoltar = empilharVoltar(() => {
    s.tirarPainelDoVoltar = null;
    abrirPainel(s, null);
  });
  atualizarBarra(s);
  painel.scrollLeft = 0;
}

function contarPalavras(s) {
  const st = s.editor.storage.characterCount;
  return st ? st.words() : 0;
}

function mostrarStatus(s, texto) {
  s.statusSalvo = texto || s.statusSalvo;
  const palavras = contarPalavras(s);
  s.raiz.querySelector("[data-status]").textContent =
    `${s.statusSalvo} • ${palavras.toLocaleString("pt-BR")} palavra${palavras === 1 ? "" : "s"}`;
}

/** Mantém a barra logo acima do teclado (quando o Android não encolhe a tela sozinho). */
function ligarTeclado(s) {
  const vv = window.visualViewport;
  const ajustar = () => {
    const teclado = vv ? Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop)) : 0;
    s.raiz.style.setProperty("--teclado", `${teclado}px`);
    s.raiz.classList.toggle("com-teclado", teclado > 60);
  };
  ajustar();
  if (!vv) return () => {};
  vv.addEventListener("resize", ajustar);
  vv.addEventListener("scroll", ajustar);
  return () => {
    vv.removeEventListener("resize", ajustar);
    vv.removeEventListener("scroll", ajustar);
  };
}

function mostrarInformacoes(s) {
  const st = s.editor.storage.characterCount;
  const texto = s.editor.getText();
  const paragrafos = texto.split(/\n+/).filter((p) => p.trim()).length;
  const linhas = [
    ["Palavras", (st ? st.words() : 0).toLocaleString("pt-BR")],
    ["Caracteres", (st ? st.characters() : texto.length).toLocaleString("pt-BR")],
    ["Parágrafos", paragrafos.toLocaleString("pt-BR")],
    ["Leitura (aprox.)", `${Math.max(1, Math.round((st ? st.words() : 0) / 220))} min`]
  ];
  abrirFolha({
    titulo: "Informações",
    corpo: `<dl class="text-sm divide-y" style="border-color: var(--cor-borda)">${linhas.map(([k, v]) => `
      <div class="flex justify-between gap-4 py-2.5"><dt class="texto-suave">${escapeHtml(k)}</dt>
      <dd class="font-medium">${escapeHtml(v)}</dd></div>`).join("")}</dl>`
  });
}

async function renomear(s) {
  const nome = await pedirTexto({ titulo: "Renomear", rotulo: "Nome do documento", valor: s.doc.nome, selecionarSemExtensao: true });
  if (!nome || nome === s.doc.nome) return;
  const final = extensaoDe(nome) ? nome : `${nome}.${s.doc.ext || "docx"}`;
  await renomearDocumento(s.doc.id, final);
  s.doc.nome = final;
  s.raiz.querySelector("[data-nome]").textContent = final;
}

async function abrirMenu(s) {
  menuAcoes({
    titulo: s.doc.nome,
    itens: [
      {
        icone: "file-down", rotulo: "Exportar (PDF, Word, HTML, Markdown, TXT)",
        acao: async () => {
          await s.autosave.salvarAgora();
          const { exportarDocumento } = await import("../export/exportar.js");
          exportarDocumento(s.doc.id);
        }
      },
      {
        icone: "share-2", rotulo: "Compartilhar",
        acao: async () => {
          await s.autosave.salvarAgora();
          const { exportarDocumento } = await import("../export/exportar.js");
          exportarDocumento(s.doc.id, { acao: "compartilhar" });
        }
      },
      { icone: "book-open", rotulo: "Ver em modo leitura", acao: () => irParaLeitura(s) },
      { icone: "pencil", rotulo: "Renomear", acao: () => renomear(s) },
      { icone: "info", rotulo: "Informações (palavras, caracteres)", acao: () => mostrarInformacoes(s) }
    ]
  });
}

async function irParaLeitura(s) {
  const id = s.doc.id;
  await fecharEditorTexto({ irParaHome: false });
  const { abrirDocumento } = await import("../ui/workspace.js");
  await abrirDocumento(id);
}

/**
 * Abre o editor de texto.
 * @param {string} id
 * @param {{ html: string }} opcoes  conteúdo inicial (do banco ou convertido do arquivo original)
 */
export async function abrirEditorTexto(id, { html }) {
  const doc = await obterDocumento(id);
  if (!doc) {
    mostrarToast("Documento não encontrado", "erro");
    return;
  }
  if (sessao) await fecharEditorTexto({ irParaHome: false });
  estado.tela = "editor";
  estado.docAbertoId = id;
  await marcarAberto(id);

  const s = {
    doc,
    raiz: montarTela(doc),
    editor: null,
    itens: itensDaBarra(),
    painelAberto: null,
    tirarPainelDoVoltar: null,
    statusSalvo: "Salvo",
    limpezas: []
  };
  sessao = s;
  desenharIcones(s.raiz);
  desenharBarra(s);

  s.autosave = criarAutoSave(
    () => salvarConteudoEditado(id, { html: s.editor.getHTML() }),
    { nome: `editor:${id}`, atraso: 1000 }
  );
  s.limpezas.push(ouvir("autosave:status", (info) => {
    if (!info || info.nome !== `editor:${id}` || sessao !== s) return;
    if (info.status === "pendente") mostrarStatus(s, "Editando...");
    else if (info.status === "salvando") mostrarStatus(s, "Salvando...");
    else if (info.status === "salvo") mostrarStatus(s, "Salvo");
    else if (info.status === "erro") {
      mostrarStatus(s, "⚠ Não salvo");
      mostrarToast("Não deu para salvar. Tentando de novo...", "erro");
      setTimeout(() => s.autosave.agendar(), 3000);
    }
  }));

  s.editor = new Editor({
    element: s.raiz.querySelector("[data-folha]"),
    content: html || "<p></p>",
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2, 3] },
        link: { openOnClick: false, autolink: true, defaultProtocol: "https" },
        undoRedo: { depth: 300 }
      }),
      Highlight.configure({ multicolor: true }),
      TextStyle,
      Color,
      TextAlign.configure({ types: ["heading", "paragraph"] }),
      TableKit.configure({ table: { resizable: false } }),
      Image.configure({ allowBase64: true }),
      TaskList,
      TaskItem.configure({
        nested: true,
        a11y: {
          checkboxLabel: (node, marcado) =>
            `${marcado ? "Tarefa feita" : "Tarefa a fazer"}: ${node.textContent || "tarefa vazia"}`
        }
      }),
      Placeholder.configure({ placeholder: "Comece a escrever aqui..." }),
      CharacterCount
    ],
    editorProps: {
      attributes: { class: "conteudo-editor", spellcheck: "true", "aria-label": "Texto do documento" },
      // Mantém o cursor longe das barras ao rolar sozinho
      scrollMargin: { top: 72, bottom: 140, left: 0, right: 0 },
      scrollThreshold: { top: 72, bottom: 140, left: 0, right: 0 }
    },
    onUpdate: () => {
      if (sessao !== s) return;
      s.autosave.agendar();
      atualizarBarra(s);
    },
    onSelectionUpdate: () => atualizarBarra(s),
    onTransaction: () => atualizarBarra(s)
  });
  mostrarStatus(s, "Salvo");
  atualizarBarra(s);

  // A barra e o painel não podem tirar o foco do texto (o teclado fecharia a cada toque)
  const naoRoubarFoco = (e) => {
    if (e.target.closest("button")) e.preventDefault();
  };
  for (const seletor of ["[data-ferramentas]", "[data-painel]"]) {
    s.raiz.querySelector(seletor).addEventListener("pointerdown", naoRoubarFoco);
    s.raiz.querySelector(seletor).addEventListener("mousedown", naoRoubarFoco);
  }
  s.raiz.querySelector("[data-ferramentas]").addEventListener("click", (e) => {
    const botao = e.target.closest("[data-item]");
    if (!botao || botao.disabled) return;
    const item = s.itens[Number(botao.dataset.item)];
    if (item.painel) {
      abrirPainel(s, item.painel);
      return;
    }
    if (s.painelAberto) abrirPainel(s, null);
    item.acao(s.editor);
  });
  s.raiz.querySelector("[data-painel]").addEventListener("click", (e) => {
    const botao = e.target.closest("[data-painel-acao]");
    if (!botao) return;
    const continuaAberto = executarPainel(botao.dataset.painelAcao, s.editor);
    if (!continuaAberto) abrirPainel(s, null);
  });
  // Tocar no espaço vazio embaixo do texto põe o cursor no fim (folha curta no celular)
  s.raiz.querySelector("[data-rolagem]").addEventListener("click", (e) => {
    if (e.target === e.currentTarget || e.target.matches("[data-folha]")) s.editor.chain().focus("end").run();
  });

  s.raiz.querySelector("header").addEventListener("click", (e) => {
    const botao = e.target.closest("[data-acao]");
    if (!botao) return;
    const acao = botao.dataset.acao;
    if (acao === "voltar") fecharEditorTexto();
    else if (acao === "renomear") renomear(s);
    else if (acao === "ler") irParaLeitura(s);
    else if (acao === "menu") abrirMenu(s);
  });

  s.limpezas.push(ligarTeclado(s));
  s.limpezas.push(empilharVoltar(() => fecharEditorTexto({ peloVoltar: true })));

  // Documento novo: já começa digitando
  if (doc.origem === "novo" && !doc.tamanho) {
    s.editor.commands.focus("end");
  }
  emitir("documento:aberto", id);
}

/** Salva e fecha o editor. */
export async function fecharEditorTexto({ peloVoltar = false, irParaHome = true } = {}) {
  const s = sessao;
  if (!s) return;
  sessao = null;
  try {
    await s.autosave.encerrar();
  } catch (erro) {
    console.error("Falha ao salvar ao fechar:", erro);
    mostrarToast("Atenção: a última mudança pode não ter sido salva", "erro", 4500);
  }
  if (s.tirarPainelDoVoltar) s.tirarPainelDoVoltar();
  const limpezas = peloVoltar ? s.limpezas.slice(0, -1) : s.limpezas;
  limpezas.forEach((fn) => fn());
  if (s.editor && !s.editor.isDestroyed) s.editor.destroy();
  emitir("documento:fechado", s.doc.id);
  if (irParaHome) {
    estado.tela = "home";
    estado.docAbertoId = null;
    emitir("navegar:home");
  }
}
