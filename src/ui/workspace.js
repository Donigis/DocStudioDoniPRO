// Tela do documento aberto: escolhe o leitor pelo formato e cuida das barras, do progresso,
// do sumário, da busca, do painel "Aa", do modo foco, da tela cheia, da leitura automática, dos destaques,
// notas e marcadores (fase 4) e da leitura em voz alta.
// A posição é gravada sozinha (só depois de a pessoa mexer no documento).
import "../styles/leitor.css";
import { estado, emitir, ouvir } from "../core/estado.js";
import { empilharVoltar, definirTelaCheia, emTelaCheia } from "../core/plataforma.js";
import { desenharIcones } from "../core/icones.js";
import { escapeHtml, formatarTamanho, formatarDataRelativa, debounce, comPrazo } from "../core/util.js";
import { carregarConfigLeitura, configLeitura, mudarConfigLeitura } from "../core/config-leitura.js";
import {
  obterDocumento, obterConteudo, marcarAberto, atualizarProgresso, salvarPosicao, obterPosicao
} from "../storage/banco.js";
import { mostrarToast } from "./toast.js";
import { mostrarCarregando, esconderCarregando, atualizarCarregando } from "./carregando.js";
import { abrirFolha, menuAcoes, confirmar } from "./modais.js";
import { abrirPainelLeitura } from "./painel-leitura.js";
import { abrirGavetaLeitura, montarListaSumario } from "./sumario.js";
import { criarBusca } from "./busca.js";
import { criarAutoRolagem } from "./auto-rolagem.js";
import { criarMenuSelecao } from "./selecao.js";
import { criarAnotacoes } from "./anotacoes.js";
import { criarPlayerVoz } from "./tts-player.js";
import { abrirEditor, podeEditar } from "../editors/abrir-editor.js";

let sessao = null; // tudo do documento aberto (para fechar e limpar)

async function criarLeitor(doc, ctx) {
  if (doc.tipo === "pdf") return (await import("../readers/leitor-pdf.js")).criarLeitorPdf(ctx);
  if (doc.tipo === "epub") return (await import("../readers/leitor-epub.js")).criarLeitorEpub(ctx);
  if (doc.tipo === "imagem") return (await import("../readers/leitor-imagem.js")).criarLeitorImagem(ctx);
  return (await import("../readers/leitor-fluxo.js")).criarLeitorFluxo(ctx);
}

function formatarTempo(minutos) {
  if (!isFinite(minutos) || minutos <= 0) return "";
  if (minutos < 1) return "menos de 1 min";
  if (minutos < 60) return `${Math.round(minutos)} min`;
  const h = Math.floor(minutos / 60);
  const m = Math.round(minutos % 60);
  return m ? `${h} h ${m} min` : `${h} h`;
}

function montarMoldura(doc) {
  const app = document.getElementById("app");
  app.innerHTML = `
    <div id="workspace">
      <div id="area-leitor"></div>
      <div id="progresso-fino"></div>

      <header class="barra-topo">
        <div class="max-w-4xl mx-auto px-1 h-14 flex items-center gap-0.5">
          <button type="button" data-acao="voltar" aria-label="Voltar para a biblioteca" class="toque rounded-xl">
            <i data-lucide="arrow-left" class="w-5 h-5"></i></button>
          <div class="min-w-0 flex-1 px-1">
            <p class="text-sm font-bold truncate">${escapeHtml(doc.nome)}</p>
            <p data-subtitulo class="text-[11px] texto-suave truncate">${escapeHtml(doc.rotulo)}</p>
          </div>
          <button type="button" data-acao="busca" aria-label="Buscar no documento" class="toque rounded-xl" hidden>
            <i data-lucide="search" class="w-5 h-5"></i></button>
          <button type="button" data-acao="sumario" aria-label="Sumário" class="toque rounded-xl" hidden>
            <i data-lucide="list" class="w-5 h-5"></i></button>
          <button type="button" data-acao="aparencia" aria-label="Aparência e leitura" class="toque rounded-xl">
            <i data-lucide="type" class="w-5 h-5"></i></button>
          <button type="button" data-acao="menu" aria-label="Mais opções" class="toque rounded-xl">
            <i data-lucide="ellipsis-vertical" class="w-5 h-5"></i></button>
        </div>
        <div data-busca hidden></div>
      </header>

      <footer class="barra-rodape">
        <div class="max-w-4xl mx-auto px-3 pt-1">
          <input type="range" data-slider class="slider-progresso" min="0" max="1000" value="0"
                 aria-label="Ir para outra parte do documento" />
          <div class="flex items-center justify-between gap-2 min-h-[36px] pb-1">
            <p data-info class="text-[11px] texto-suave truncate tabular-nums"></p>
            <div data-extras class="flex items-center gap-0.5 shrink-0"></div>
          </div>
        </div>
      </footer>
    </div>`;
  return app.querySelector("#workspace");
}

function atualizarRodape(s) {
  if (!s.leitor || !s.raiz.isConnected) return;
  const p = s.leitor.progresso();
  const pct = Math.round(p.fracao * 100);
  const partes = [];
  if (p.total > 1) partes.push(`${p.rotulo || "Pág."} ${p.pagina} de ${p.total}`);
  partes.push(`${pct}%`);
  const palavras = s.leitor.palavrasTotal ? s.leitor.palavrasTotal() : 0;
  if (palavras > 0 && p.fracao < 0.999) {
    const tempo = formatarTempo((palavras * (1 - p.fracao)) / configLeitura().palavrasPorMinuto);
    if (tempo) partes.push(`${tempo} restantes`);
  }
  s.raiz.querySelector("[data-info]").textContent = partes.join(" • ");
  if (!s.arrastandoSlider) s.raiz.querySelector("[data-slider]").value = String(Math.round(p.fracao * 1000));
  s.raiz.querySelector("#progresso-fino").style.width = `${pct}%`;
  const capitulo = s.leitor.capituloAtual ? s.leitor.capituloAtual() : "";
  s.raiz.querySelector("[data-subtitulo]").textContent = capitulo || s.doc.rotulo;
}

async function gravarProgresso(s) {
  if (!s.leitor || !s.interagiu) return;
  const p = s.leitor.progresso();
  const pos = s.leitor.posicao();
  await Promise.all([
    salvarPosicao(s.doc.id, pos),
    atualizarProgresso(s.doc.id, { progresso: p.fracao, paginaAtual: p.pagina, paginasTotal: p.total })
  ]);
}

function alternarBarras(s, mostrar) {
  const ocultar = mostrar === undefined ? !s.raiz.classList.contains("barras-ocultas") : !mostrar;
  s.raiz.classList.toggle("barras-ocultas", ocultar);
}

function mostrarInformacoes(s) {
  const d = s.doc;
  const p = s.leitor ? s.leitor.progresso() : { fracao: 0 };
  const linhas = [
    ["Nome", d.nome],
    ["Formato", d.rotulo],
    ["Tamanho", d.tamanho ? formatarTamanho(d.tamanho) : "—"],
    ["Adicionado", new Date(d.criadoEm).toLocaleString("pt-BR")],
    ["Aberto", formatarDataRelativa(d.abertoEm)],
    ["Lido", `${Math.round(p.fracao * 100)}%`]
  ];
  if (s.leitor && s.leitor.palavrasTotal && s.leitor.palavrasTotal()) {
    linhas.push(["Palavras (aprox.)", s.leitor.palavrasTotal().toLocaleString("pt-BR")]);
  }
  abrirFolha({
    titulo: "Informações",
    corpo: `<dl class="text-sm divide-y" style="border-color: var(--cor-borda)">${linhas.map(([k, v]) => `
      <div class="flex justify-between gap-4 py-2.5"><dt class="texto-suave">${escapeHtml(k)}</dt>
      <dd class="font-medium text-right break-all">${escapeHtml(v)}</dd></div>`).join("")}</dl>`
  });
}

function abrirMenu(s) {
  const r = s.leitor ? s.leitor.recursos : {};
  const cfg = configLeitura();
  const itens = [];
  if (podeEditar(s.doc)) {
    itens.push({
      icone: "square-pen",
      rotulo: s.doc.tipo === "planilha" ? "Editar planilha" : "Editar documento",
      acao: () => editarDocumento(s)
    });
  }
  itens.push({
    icone: "file-down", rotulo: "Exportar / compartilhar...",
    acao: async () => {
      const { exportarDocumento } = await import("../export/exportar.js");
      exportarDocumento(s.doc.id);
    }
  });
  if (r.paginado) {
    itens.push(cfg.modo === "paginado"
      ? { icone: "scroll-text", rotulo: "Mudar para rolagem contínua", acao: () => mudarConfigLeitura({ modo: "rolagem" }) }
      : { icone: "book-open", rotulo: "Mudar para páginas (estilo livro)", acao: () => mudarConfigLeitura({ modo: "paginado" }) });
  }
  itens.push({ icone: "eye-off", rotulo: "Modo foco (esconder barras)", acao: () => {
    alternarBarras(s, false);
    mostrarToast("Toque no meio da tela para ver as barras", "info", 2200);
  } });
  itens.push(emTelaCheia()
    ? { icone: "shrink", rotulo: "Sair da tela cheia", acao: () => definirTelaCheia(false) }
    : { icone: "expand", rotulo: "Tela cheia", acao: async () => {
      await definirTelaCheia(true);
      alternarBarras(s, false);
    } });
  if (s.voz) {
    itens.push({ icone: "headphones", rotulo: "Ouvir (leitura em voz alta)", acao: () => s.voz.abrir() });
  }
  if (r.autoRolagem) {
    itens.push({ icone: "gauge", rotulo: "Leitura automática (rolar sozinho)", acao: () => {
      if (s.voz) s.voz.fechar();
      alternarBarras(s, false);
      s.auto.abrir();
    } });
  }
  if (s.anotacoes) {
    itens.push({ icone: "notebook-pen", rotulo: "Notas e marcadores", acao: () => abrirGaveta(s, "notas") });
    itens.push({ icone: "file-down", rotulo: "Exportar anotações", acao: () => s.anotacoes.exportar() });
  }
  itens.push({ icone: "info", rotulo: "Informações do documento", acao: () => mostrarInformacoes(s) });
  menuAcoes({ titulo: s.doc.nome, itens });
}

/** Sai do leitor direto para o editor (sem passar pela biblioteca). */
async function editarDocumento(s) {
  const id = s.doc.id;
  await encerrarSessao();
  emitir("documento:fechado", id);
  estado.tela = "home";
  estado.docAbertoId = null;
  await abrirEditor(id);
  if (estado.tela !== "editor") emitir("navegar:home"); // o editor não abriu: volta para a biblioteca
}

/** Gaveta com as abas Sumário, Notas e Marcadores. */
async function abrirGaveta(s, abaInicial = "sumario") {
  const r = s.leitor.recursos;
  const abas = [];
  if (r.sumario) {
    const itens = await s.leitor.sumario();
    abas.push({
      id: "sumario",
      rotulo: s.doc.tipo === "pdf" && itens[0] && itens[0].soPaginas ? "Páginas" : "Sumário",
      montar: (el, fechar) => montarListaSumario(el, {
        itens,
        atual: s.leitor.capituloAtual ? s.leitor.capituloAtual() : "",
        vazio: "Este documento não tem títulos. Use a barra de progresso embaixo para andar pelo texto.",
        aoEscolher: (item) => {
          s.interagiu = true;
          s.leitor.irPara(item.alvo);
        }
      }, fechar)
    });
  }
  if (s.anotacoes) {
    const contar = (n) => (n ? ` (${n})` : "");
    abas.push({
      id: "notas",
      rotulo: `Notas${contar(s.anotacoes.totalDestaques())}`,
      montar: (el, fechar) => s.anotacoes.montarAbaNotas(el, () => {
        s.interagiu = true;
        fechar();
      })
    });
    abas.push({
      id: "marcadores",
      rotulo: `Marcadores${contar(s.anotacoes.totalMarcadores())}`,
      montar: (el, fechar) => s.anotacoes.montarAbaMarcadores(el, () => {
        s.interagiu = true;
        fechar();
      })
    });
  }
  if (!abas.length) return;
  const gaveta = abrirGavetaLeitura({ abas, abaInicial: abas.some((a) => a.id === abaInicial) ? abaInicial : abas[0].id });
  if (s.anotacoes) s.anotacoes.ligarGaveta(gaveta);
}

/** Ícone do marcador no rodapé: cheio quando a página atual já está marcada. */
function atualizarBotaoMarcador(s) {
  const botao = s.raiz.querySelector("[data-marcador]");
  if (!botao || !s.anotacoes) return;
  const marcado = s.anotacoes.temMarcadorAqui();
  if (botao.dataset.estado === String(marcado)) return;
  botao.dataset.estado = String(marcado);
  botao.setAttribute("aria-label", marcado ? "Tirar o marcador desta página" : "Marcar esta página");
  botao.setAttribute("aria-pressed", String(marcado));
  botao.innerHTML = `<i data-lucide="${marcado ? "bookmark-check" : "bookmark-plus"}" class="w-5 h-5"></i>`;
  desenharIcones(botao);
}

/** Mostra ou esconde o menu de cores/nota conforme a seleção de texto. */
function conferirSelecao(s) {
  if (!s.menuSelecao || !s.leitor || !s.leitor.ancoraDaSelecao) return;
  const info = s.leitor.ancoraDaSelecao();
  if (info) s.menuSelecao.mostrar(info);
  else s.menuSelecao.esconder();
}

function aoAcaoSelecao(s, acao, info, valor) {
  s.interagiu = true;
  if (acao === "cor") s.anotacoes.criarDestaque(info, valor);
  else if (acao === "nota") s.anotacoes.anotarSelecao(info);
  else if (acao === "copiar") {
    s.anotacoes.copiarTexto(info.texto);
    s.leitor.limparSelecao();
  } else if (acao === "buscar" && s.busca) {
    s.leitor.limparSelecao();
    s.busca.abrir(info.texto);
  }
}

function ligarTeclado(s) {
  const aoTeclar = (e) => {
    if (estado.docAbertoId !== s.doc.id || !s.leitor) return;
    const alvo = e.target;
    if (alvo && (alvo.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(alvo.nodeName))) return;
    if (document.querySelector("[role=dialog]")) return;
    s.interagiu = true;
    if (["ArrowRight", "PageDown", " "].includes(e.key)) {
      e.preventDefault();
      s.leitor.proximaPagina();
    } else if (["ArrowLeft", "PageUp"].includes(e.key)) {
      e.preventDefault();
      s.leitor.paginaAnterior();
    } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "f" && s.busca) {
      e.preventDefault();
      s.busca.abrir();
    }
  };
  document.addEventListener("keydown", aoTeclar);
  return () => document.removeEventListener("keydown", aoTeclar);
}

function mostrarErro(s, erro) {
  const area = s.raiz.querySelector("#area-leitor");
  area.innerHTML = `
    <div class="absolute inset-0 flex items-center justify-center p-6" style="padding-top: var(--altura-topo)">
      <div class="superficie rounded-3xl p-6 max-w-sm text-center">
        <p class="font-bold mb-1">Não deu para abrir este arquivo</p>
        <p class="text-sm texto-suave mb-4 break-words">${escapeHtml((erro && erro.message) || String(erro))}</p>
        <button type="button" data-como-texto class="w-full min-h-[48px] rounded-2xl bg-blue-600 text-white font-semibold">
          Tentar abrir como texto</button>
      </div>
    </div>`;
  const botaoTexto = area.querySelector("[data-como-texto]");
  // PDF, EPUB e imagem abertos "como texto" só mostram símbolos: o botão não ajuda
  if (["pdf", "epub", "imagem"].includes(s.doc.tipo)) {
    botaoTexto.textContent = "Voltar para a biblioteca";
    botaoTexto.addEventListener("click", () => fecharDocumento());
    return;
  }
  botaoTexto.addEventListener("click", async () => {
    area.innerHTML = "";
    await iniciarLeitor(s, { ...s.doc, tipo: "texto" });
  });
}

async function iniciarLeitor(s, docParaLeitor) {
  const ctx = {
    doc: docParaLeitor,
    conteudo: s.conteudo,
    config: configLeitura(),
    posicaoInicial: s.posicao,
    aoMudar: () => {
      if (sessao !== s) return;
      atualizarRodape(s);
      atualizarBotaoMarcador(s);
      if (s.menuSelecao && s.menuSelecao.aberto()) s.conferirSelecaoDepois();
      s.gravarDepois();
    },
    aoToqueCentro: () => alternarBarras(s),
    aoSelecaoMudou: () => s.conferirSelecaoDepois(),
    aoTocarDestaque: (id) => {
      if (s.anotacoes) s.anotacoes.abrirDestaque(id);
    },
    aoCarregando: (texto) => {
      if (texto) {
        if (!s.carregandoAberto) {
          mostrarCarregando(texto, "Tudo no seu aparelho");
          s.carregandoAberto = true;
        } else {
          atualizarCarregando(texto, null);
        }
      } else if (s.carregandoAberto) {
        esconderCarregando();
        s.carregandoAberto = false;
      }
    },
    aoLinkExterno: async (url) => {
      const ok = await confirmar({
        titulo: "Abrir link externo?",
        mensagem: `${url}\n\nVai abrir no navegador (precisa de internet).`,
        textoOk: "Abrir"
      });
      if (ok) window.open(url, "_blank", "noopener");
    }
  };

  mostrarCarregando("Abrindo documento...", s.doc.nome);
  try {
    // Prazo geral: nenhum formato pode deixar a tela "carregando" para sempre sem dizer o motivo
    await comPrazo((async () => {
      s.leitor = await criarLeitor(docParaLeitor, ctx);
      if (sessao !== s) return;
      await s.leitor.montar(s.raiz.querySelector("#area-leitor"));
      await s.leitor.restaurar(s.posicao);
    })(), 180000, "O documento não abriu em 3 minutos. Ele pode ser grande demais para este aparelho.");
    if (sessao !== s) {
      if (s.leitor) s.leitor.destruir();
      return;
    }
  } catch (erro) {
    console.error("Falha ao abrir o documento:", erro);
    if (s.leitor) {
      try {
        s.leitor.destruir();
      } catch {
        // já estava quebrado
      }
    }
    s.leitor = null;
    esconderCarregando();
    mostrarErro(s, erro);
    return;
  }
  esconderCarregando();

  const r = s.leitor.recursos;
  s.raiz.querySelector('[data-acao="busca"]').hidden = !r.busca;
  s.raiz.querySelector('[data-acao="sumario"]').hidden = !(r.sumario || r.destaques);
  if (r.busca) s.busca = criarBusca({ barra: s.raiz.querySelector("[data-busca]"), leitor: s.leitor });
  if (r.autoRolagem) s.auto = criarAutoRolagem({ raiz: s.raiz, leitor: s.leitor });
  if (r.voz) s.voz = criarPlayerVoz({ raiz: s.raiz, leitor: s.leitor, aoAbrir: () => s.auto && s.auto.fechar() });
  if (r.destaques) {
    s.anotacoes = criarAnotacoes({ doc: s.doc, leitor: s.leitor, aoMudarMarcadores: () => atualizarBotaoMarcador(s) });
    if (!s.menuSelecao) s.menuSelecao = criarMenuSelecao({ aoAcao: (acao, info, valor) => aoAcaoSelecao(s, acao, info, valor) });
    try {
      await s.anotacoes.recarregar();
    } catch (erro) {
      console.error("Falha ao carregar as anotações:", erro);
    }
  }

  const extras = s.raiz.querySelector("[data-extras]");
  const lista = s.leitor.extras ? s.leitor.extras() : [];
  // Fixos de todo leitor de texto: marcar a página e ouvir em voz alta
  const fixos = [];
  if (r.destaques) {
    fixos.push(`<button type="button" data-marcador aria-label="Marcar esta página" class="toque rounded-xl">
      <i data-lucide="bookmark-plus" class="w-5 h-5"></i></button>`);
  }
  if (r.voz) {
    fixos.push(`<button type="button" data-ouvir aria-label="Ouvir em voz alta" title="Ouvir" class="toque rounded-xl">
      <i data-lucide="headphones" class="w-5 h-5"></i></button>`);
  }
  extras.innerHTML = fixos.join("") + lista.map((x, i) => `
    <button type="button" data-extra="${i}" aria-label="${escapeHtml(x.rotulo)}" title="${escapeHtml(x.rotulo)}"
            class="toque rounded-xl"><i data-lucide="${x.icone}" class="w-5 h-5"></i></button>`).join("");
  const botaoMarcador = extras.querySelector("[data-marcador]");
  if (botaoMarcador) {
    botaoMarcador.addEventListener("click", () => {
      s.interagiu = true;
      s.anotacoes.alternarMarcador();
    });
  }
  const botaoOuvir = extras.querySelector("[data-ouvir]");
  if (botaoOuvir) botaoOuvir.addEventListener("click", () => s.voz.abrir());
  extras.querySelectorAll("[data-extra]").forEach((b) => {
    b.addEventListener("click", () => {
      s.interagiu = true;
      lista[Number(b.dataset.extra)].acao();
    });
  });
  if (!r.sumario && !lista.length && s.doc.tipo === "imagem") {
    s.raiz.querySelector("[data-slider]").hidden = true;
  }
  desenharIcones(s.raiz);
  atualizarRodape(s);
  atualizarBotaoMarcador(s);
}

/** Abre um documento da biblioteca. */
export async function abrirDocumento(id) {
  const doc = await obterDocumento(id);
  if (!doc) {
    mostrarToast("Documento não encontrado", "erro");
    return;
  }
  if (sessao) await encerrarSessao();

  estado.tela = "workspace";
  estado.docAbertoId = id;
  await marcarAberto(id);
  const [conteudo, posicao] = await Promise.all([obterConteudo(id), obterPosicao(id), carregarConfigLeitura()]);
  if (!conteudo) {
    mostrarToast("O conteúdo deste documento sumiu do aparelho", "erro");
    estado.tela = "home";
    emitir("navegar:home");
    return;
  }

  const s = {
    doc,
    conteudo,
    posicao,
    leitor: null,
    raiz: montarMoldura(doc),
    interagiu: false,
    arrastandoSlider: false,
    carregandoAberto: false,
    busca: null,
    auto: null,
    voz: null,
    anotacoes: null,
    menuSelecao: null,
    limpezas: []
  };
  sessao = s;
  s.gravarDepois = debounce(() => gravarProgresso(s), 800);
  // A seleção muda muitas vezes enquanto o dedo arrasta: confere só quando para
  s.conferirSelecaoDepois = debounce(() => {
    if (sessao === s) conferirSelecao(s);
  }, 250);
  const aoMudarSelecao = () => s.conferirSelecaoDepois();
  document.addEventListener("selectionchange", aoMudarSelecao);
  s.limpezas.push(() => document.removeEventListener("selectionchange", aoMudarSelecao));
  desenharIcones(s.raiz);

  // Qualquer toque/tecla/rolagem conta como "a pessoa leu": antes disso a posição não é gravada
  const marcarInteracao = () => {
    s.interagiu = true;
  };
  for (const tipo of ["pointerdown", "wheel", "touchstart", "keydown"]) {
    s.raiz.addEventListener(tipo, marcarInteracao, { passive: true, capture: true });
  }

  s.raiz.addEventListener("click", (e) => {
    const botao = e.target.closest("[data-acao]");
    if (!botao) return;
    const acao = botao.dataset.acao;
    if (acao === "voltar") fecharDocumento();
    else if (acao === "busca" && s.busca) s.busca.abrir();
    else if (acao === "sumario" && s.leitor) abrirGaveta(s);
    else if (acao === "aparencia") abrirPainelLeitura(s.leitor ? s.leitor.recursos : null);
    else if (acao === "menu") abrirMenu(s);
  });

  const slider = s.raiz.querySelector("[data-slider]");
  slider.addEventListener("input", () => {
    s.arrastandoSlider = true;
    s.raiz.querySelector("[data-info]").textContent = `Ir para ${Math.round(Number(slider.value) / 10)}%`;
  });
  slider.addEventListener("change", () => {
    s.arrastandoSlider = false;
    s.interagiu = true;
    if (s.leitor) s.leitor.irParaFracao(Number(slider.value) / 1000);
  });

  const aplicarConfig = debounce((cfg) => {
    if (s.leitor) s.leitor.aplicarConfig(cfg);
  }, 120);
  s.limpezas.push(ouvir("leitura:config", (cfg) => {
    s.interagiu = true;
    aplicarConfig(cfg);
  }));
  s.limpezas.push(ouvir("tema:mudou", () => {
    if (s.leitor && s.leitor.aoMudarTema) s.leitor.aoMudarTema();
  }));
  s.limpezas.push(ligarTeclado(s));
  s.limpezas.push(empilharVoltar(() => fecharDocumento(true)));

  await iniciarLeitor(s, doc);
  emitir("documento:aberto", id);
}

async function encerrarSessao(peloVoltar = false) {
  const s = sessao;
  if (!s) return;
  sessao = null;
  s.gravarDepois.cancelar();
  try {
    await gravarProgresso(s);
  } catch (erro) {
    console.error("Falha ao gravar a posição:", erro);
  }
  s.conferirSelecaoDepois.cancelar();
  if (s.voz) s.voz.fechar();
  if (s.menuSelecao) s.menuSelecao.destruir();
  if (s.auto) s.auto.fechar();
  if (s.busca) s.busca.fechar();
  if (s.carregandoAberto) esconderCarregando();
  // A última limpeza é o registro do botão Voltar: se foi ele que fechou, já saiu da pilha
  const limpezas = peloVoltar ? s.limpezas.slice(0, -1) : s.limpezas;
  limpezas.forEach((fn) => fn());
  if (s.leitor) {
    try {
      s.leitor.destruir();
    } catch (erro) {
      console.warn("Erro ao fechar o leitor:", erro);
    }
  }
  if (emTelaCheia()) definirTelaCheia(false);
}

export async function fecharDocumento(peloVoltar = false) {
  if (estado.tela !== "workspace") return;
  const id = estado.docAbertoId;
  await encerrarSessao(peloVoltar === true);
  estado.tela = "home";
  estado.docAbertoId = null;
  emitir("documento:fechado", id);
  emitir("navegar:home");
}
