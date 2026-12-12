// Leitor de fluxo: tudo o que vira HTML (TXT, MD, HTML, RTF, código, DOCX, ODT, PPTX, planilhas).
// Dois modos: "rolagem" (contínuo) e "paginado" (colunas CSS, uma tela por página, toque/deslize para virar).
// A posição é guardada pelo número do bloco (parágrafo/título): mudar fonte ou tamanho não perde o lugar.
import { converterParaHtml } from "./conversores.js";
import { montarRegex, marcarOcorrencias, limparMarcas } from "./busca-texto.js";
import {
  deslocamentoDe, faixaDeDeslocamentos, envolverFaixa, removerDestaques, textoDaFaixa
} from "./ancoras.js";
import { FONTES } from "../core/config-leitura.js";

const SELETOR_BLOCOS = "p, h1, h2, h3, h4, h5, h6, li, pre, blockquote, table, img, figure, hr, dt, dd";

/**
 * Espera dois quadros de tela (o layout assentar). Com o app em segundo plano o navegador não desenha
 * quadros: o tempo-limite evita que a abertura do documento fique parada esperando.
 */
function esperarQuadros() {
  return new Promise((resolver) => {
    const limite = setTimeout(resolver, 150);
    requestAnimationFrame(() => requestAnimationFrame(() => {
      clearTimeout(limite);
      resolver();
    }));
  });
}

/**
 * @param {{ doc: object, conteudo: object, config: object, aoMudar: () => void, aoToqueCentro: () => void,
 *           aoLinkExterno: (url: string) => void }} ctx
 */
export async function criarLeitorFluxo(ctx) {
  const { html, classe, permitePaginado } = await converterParaHtml(ctx.doc, ctx.conteudo);

  let area = null;
  let caixa = null;
  let conteudo = null;
  let blocos = [];
  let titulos = [];
  let palavras = 0;
  let config = { ...ctx.config };
  let modo = permitePaginado ? config.modo : "rolagem";
  let pagina = 0;
  let totalPaginas = 1;
  let marcas = [];
  let indiceMarca = -1;
  let acumuladoAuto = 0;
  let alvoAuto = null;
  let observadorTamanho = null;
  let quadroPendente = 0;
  let toqueInicio = null;
  let destaques = []; // { id, cor, nota, ancora: { tipo: "fluxo", blocoInicio, inicio, blocoFim, fim } }
  let paragrafosVoz = null; // [{ el, texto }]
  let elVoz = null;

  function avisarMudanca() {
    if (quadroPendente) return;
    quadroPendente = requestAnimationFrame(() => {
      quadroPendente = 0;
      ctx.aoMudar();
    });
  }

  // ------------------------------------------------------------------------------------------------------------
  // MEDIDAS E POSIÇÃO
  // ------------------------------------------------------------------------------------------------------------

  function larguraPagina() {
    return caixa.clientWidth;
  }

  /** Índice do primeiro bloco visível na tela. */
  function blocoVisivel() {
    if (!blocos.length) return 0;
    const ref = caixa.getBoundingClientRect();
    let esquerda = 0;
    let direita = blocos.length - 1;
    let achado = blocos.length - 1;
    if (modo === "paginado") {
      const limite = ref.left + 2;
      while (esquerda <= direita) {
        const meio = (esquerda + direita) >> 1;
        if (blocos[meio].getBoundingClientRect().right > limite) {
          achado = meio;
          direita = meio - 1;
        } else {
          esquerda = meio + 1;
        }
      }
    } else {
      const limite = ref.top + topoUtil();
      while (esquerda <= direita) {
        const meio = (esquerda + direita) >> 1;
        if (blocos[meio].getBoundingClientRect().bottom > limite) {
          achado = meio;
          direita = meio - 1;
        } else {
          esquerda = meio + 1;
        }
      }
    }
    return achado;
  }

  // Na rolagem, a barra de cima cobre o começo da tela: o "topo útil" começa abaixo dela.
  // Usa o recuo do próprio conteúdo (altura da barra + folga), igual com as barras visíveis ou ocultas.
  function topoUtil() {
    return Math.max(8, (parseFloat(getComputedStyle(conteudo).paddingTop) || 0) - 8);
  }

  function irParaElemento(el, suave = false) {
    if (!el) return;
    const ref = caixa.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    if (modo === "paginado") {
      const x = r.left - ref.left + caixa.scrollLeft;
      irParaPagina(Math.floor((x + 2) / larguraPagina()), suave);
    } else {
      caixa.scrollTo({ top: caixa.scrollTop + r.top - ref.top - topoUtil(), behavior: suave ? "smooth" : "auto" });
    }
  }

  function irParaBloco(indice, suave = false) {
    irParaElemento(blocos[Math.max(0, Math.min(blocos.length - 1, indice))], suave);
  }

  function irParaPagina(n, suave = true) {
    pagina = Math.max(0, Math.min(totalPaginas - 1, n));
    caixa.scrollTo({ left: pagina * larguraPagina(), behavior: suave ? "smooth" : "auto" });
    avisarMudanca();
  }

  function calcularPaginas() {
    if (modo !== "paginado") {
      totalPaginas = 1;
      return;
    }
    const largura = larguraPagina();
    caixa.style.setProperty("--leitor-coluna", `${Math.max(120, largura - config.margem * 2)}px`);
    totalPaginas = Math.max(1, Math.round(caixa.scrollWidth / largura));
    pagina = Math.min(pagina, totalPaginas - 1);
  }

  function aplicarVariaveis() {
    const fonte = FONTES[config.fonte] || FONTES.serif;
    const s = caixa.style;
    s.setProperty("--leitor-fonte", classe === "modo-codigo" ? FONTES.mono.css : fonte.css);
    s.setProperty("--leitor-tamanho", `${config.tamanho}px`);
    s.setProperty("--leitor-linha", String(config.linha));
    s.setProperty("--leitor-letras", `${config.letras}px`);
    s.setProperty("--leitor-margem", `${config.margem}px`);
    s.setProperty("--leitor-alinhamento", config.alinhamento === "left" ? "left" : "justify");
    s.setProperty("--leitor-hifen", config.hifenizar ? "auto" : "manual");
  }

  // Bloco que o próximo layout deve mostrar. Vários pedidos no mesmo quadro (abrir, restaurar, fonte carregou,
  // tamanho mudou) usam o MESMO alvo: o último pedido explícito vence e ninguém volta para o começo.
  let alvoPendente = null;
  let quadroLayout = 0;

  /** Refaz o layout mantendo o bloco que estava na tela. */
  function refazerLayout(blocoAntes) {
    if (typeof blocoAntes === "number") alvoPendente = blocoAntes;
    else if (alvoPendente === null) alvoPendente = blocoVisivel();
    caixa.className = modo === "paginado" ? "fluxo-paginado" : "fluxo-rolagem";
    aplicarVariaveis();
    calcularPaginas();
    cancelAnimationFrame(quadroLayout);
    quadroLayout = requestAnimationFrame(() => {
      calcularPaginas();
      irParaBloco(alvoPendente === null ? 0 : alvoPendente);
      alvoPendente = null;
      avisarMudanca();
    });
  }

  // ------------------------------------------------------------------------------------------------------------
  // TOQUES, DESLIZES, ROLAGEM
  // ------------------------------------------------------------------------------------------------------------

  function aoClicar(e) {
    const link = e.target.closest("a[href]");
    if (link) {
      e.preventDefault();
      const href = link.getAttribute("href");
      if (href.startsWith("#")) {
        const alvo = conteudo.querySelector(`[id="${CSS.escape(href.slice(1))}"], [name="${CSS.escape(href.slice(1))}"]`);
        irParaElemento(alvo, true);
      } else if (/^https?:|^mailto:/i.test(href)) {
        ctx.aoLinkExterno(href);
      }
      return;
    }
    const selecao = window.getSelection();
    if (selecao && !selecao.isCollapsed) return;
    const destaque = e.target.closest("span.destaque");
    if (destaque && ctx.aoTocarDestaque) {
      ctx.aoTocarDestaque(Number(destaque.dataset.anotacao));
      return;
    }
    if (e.target.closest(".tabela-rolavel")) return;
    if (modo === "paginado") {
      const fracaoX = e.clientX / window.innerWidth;
      if (fracaoX < 0.3) return irParaPagina(pagina - 1);
      if (fracaoX > 0.7) return irParaPagina(pagina + 1);
    }
    ctx.aoToqueCentro();
  }

  function aoTocar(e) {
    if (e.touches.length !== 1) return;
    toqueInicio = { x: e.touches[0].clientX, y: e.touches[0].clientY, t: Date.now() };
  }

  function aoSoltar(e) {
    if (!toqueInicio || modo !== "paginado") return;
    const dx = e.changedTouches[0].clientX - toqueInicio.x;
    const dy = e.changedTouches[0].clientY - toqueInicio.y;
    const rapido = Date.now() - toqueInicio.t < 700;
    toqueInicio = null;
    if (rapido && Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.3) {
      if (e.target.closest(".tabela-rolavel")) return;
      irParaPagina(pagina + (dx < 0 ? 1 : -1));
    }
  }

  function aoRolar() {
    if (modo === "paginado") {
      // O scrollLeft muda durante a animação; a página só é atualizada por irParaPagina
      return;
    }
    avisarMudanca();
  }

  // ------------------------------------------------------------------------------------------------------------
  // DESTAQUES E VOZ
  // ------------------------------------------------------------------------------------------------------------

  // Bloco -1 = o conteúdo inteiro (texto solto fora de parágrafo, raro em HTML importado)
  function elementoDoBloco(indice) {
    return indice >= 0 && blocos[indice] ? blocos[indice] : conteudo;
  }

  function blocoDoNo(no) {
    const el = no.nodeType === 1 ? no : no.parentElement;
    const bloco = el && el.closest("[data-bloco]");
    return bloco && conteudo.contains(bloco) ? Number(bloco.dataset.bloco) : -1;
  }

  function desenharDestaques() {
    if (!conteudo) return;
    removerDestaques(conteudo);
    for (const d of destaques) {
      const a = d.ancora;
      const faixa = faixaDeDeslocamentos(elementoDoBloco(a.blocoInicio), a.inicio, elementoDoBloco(a.blocoFim), a.fim);
      if (faixa) envolverFaixa(faixa, { id: d.id, cor: d.cor, temNota: Boolean(d.nota) });
    }
  }

  function montarParagrafosVoz() {
    if (paragrafosVoz) return paragrafosVoz;
    paragrafosVoz = [];
    for (const el of blocos) {
      if (/^(IMG|HR|FIGURE)$/.test(el.nodeName)) continue;
      if (el.closest("table") && el.nodeName !== "TABLE") continue; // a tabela é lida inteira
      // Bloco que tem outros blocos dentro (ex.: <li><p>) é lido pelos filhos
      if (el.nodeName !== "TABLE" && el.querySelector(SELETOR_BLOCOS)) continue;
      const texto = (el.innerText || el.textContent || "").replace(/\s+/g, " ").trim();
      if (texto) paragrafosVoz.push({ el, texto });
    }
    return paragrafosVoz;
  }

  function mostrarElemento(el) {
    const ref = caixa.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    if (modo === "paginado") {
      if (r.left < ref.left - 2 || r.left >= ref.right - 2) irParaElemento(el, false);
      return;
    }
    const topo = ref.top + topoUtil();
    if (r.top < topo || r.bottom > ref.bottom - 110) {
      caixa.scrollTo({ top: caixa.scrollTop + r.top - topo - 24, behavior: "smooth" });
    }
  }

  // ------------------------------------------------------------------------------------------------------------
  // INTERFACE PÚBLICA DO LEITOR
  // ------------------------------------------------------------------------------------------------------------

  const leitor = {
    tipo: "fluxo",
    recursos: {
      tipografia: true,
      paginado: permitePaginado,
      busca: true,
      sumario: true,
      autoRolagem: true,
      destaques: true,
      voz: true
    },

    async montar(elemento) {
      area = elemento;
      caixa = document.createElement("div");
      conteudo = document.createElement("div");
      conteudo.className = `fluxo-conteudo ${classe || ""}`;
      conteudo.lang = "pt-BR";
      conteudo.innerHTML = html;
      conteudo.querySelectorAll("table").forEach((tabela) => {
        if (tabela.parentElement && tabela.parentElement.classList.contains("tabela-rolavel")) return;
        const envoltorio = document.createElement("div");
        envoltorio.className = "tabela-rolavel";
        tabela.replaceWith(envoltorio);
        envoltorio.appendChild(tabela);
      });
      caixa.appendChild(conteudo);
      area.appendChild(caixa);

      blocos = Array.from(conteudo.querySelectorAll(SELETOR_BLOCOS));
      blocos.forEach((b, i) => {
        b.dataset.bloco = String(i);
      });
      titulos = blocos
        .map((b, i) => ({ b, i }))
        .filter(({ b }) => /^H[1-3]$/.test(b.nodeName) && b.textContent.trim())
        .map(({ b, i }) => ({ titulo: b.textContent.trim().slice(0, 140), nivel: Number(b.nodeName[1]), alvo: i }));
      palavras = (conteudo.textContent.match(/\S+/g) || []).length;

      caixa.addEventListener("click", aoClicar);
      caixa.addEventListener("touchstart", aoTocar, { passive: true });
      caixa.addEventListener("touchend", aoSoltar, { passive: true });
      caixa.addEventListener("scroll", aoRolar, { passive: true });
      refazerLayout(0);

      // A fonte (ex.: OpenDyslexic) pode terminar de carregar depois: o texto muda de tamanho sem a caixa mudar
      if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => caixa.isConnected && refazerLayout());

      let larguraAnterior = caixa.clientWidth;
      let alturaAnterior = caixa.clientHeight;
      observadorTamanho = new ResizeObserver(() => {
        if (caixa.clientWidth === larguraAnterior && caixa.clientHeight === alturaAnterior) return;
        larguraAnterior = caixa.clientWidth;
        alturaAnterior = caixa.clientHeight;
        refazerLayout();
      });
      observadorTamanho.observe(caixa);
    },

    aplicarConfig(nova) {
      const antes = blocoVisivel();
      config = { ...nova };
      modo = permitePaginado ? config.modo : "rolagem";
      refazerLayout(antes);
    },

    modo: () => modo,
    palavrasTotal: () => palavras,
    elementoConteudo: () => conteudo,
    blocos: () => blocos,

    async sumario() {
      return titulos;
    },

    irPara(alvo) {
      irParaBloco(Number(alvo), false);
    },

    capituloAtual() {
      const atual = blocoVisivel();
      let ultimo = null;
      for (const t of titulos) {
        if (t.alvo <= atual) ultimo = t;
        else break;
      }
      return ultimo ? ultimo.titulo : "";
    },

    progresso() {
      if (modo === "paginado") {
        return {
          fracao: totalPaginas > 1 ? pagina / (totalPaginas - 1) : 1,
          pagina: pagina + 1,
          total: totalPaginas
        };
      }
      const max = caixa.scrollHeight - caixa.clientHeight;
      const tela = Math.max(1, caixa.clientHeight - 80);
      return {
        fracao: max > 0 ? Math.min(1, caixa.scrollTop / max) : 1,
        pagina: Math.floor(caixa.scrollTop / tela) + 1,
        total: Math.max(1, Math.ceil(max / tela) + 1)
      };
    },

    irParaFracao(fracao) {
      const f = Math.max(0, Math.min(1, fracao));
      if (modo === "paginado") irParaPagina(Math.round(f * (totalPaginas - 1)), false);
      else caixa.scrollTop = f * (caixa.scrollHeight - caixa.clientHeight);
    },

    proximaPagina() {
      if (modo === "paginado") irParaPagina(pagina + 1);
      else caixa.scrollBy({ top: caixa.clientHeight - 120, behavior: "smooth" });
    },

    paginaAnterior() {
      if (modo === "paginado") irParaPagina(pagina - 1);
      else caixa.scrollBy({ top: -(caixa.clientHeight - 120), behavior: "smooth" });
    },

    /** Leitura automática: anda "px" pixels. Devolve false quando chegou ao fim. */
    avancarAuto(px) {
      acumuladoAuto += px;
      if (modo === "paginado") {
        if (acumuladoAuto >= caixa.clientHeight) {
          acumuladoAuto = 0;
          if (pagina >= totalPaginas - 1) return false;
          irParaPagina(pagina + 1);
        }
        return true;
      }
      acumuladoAuto = 0;
      // Posição alvo com fração: somar 1 px direto no scrollTop some no arredondamento em telas de alta densidade.
      // Se a pessoa rolou com o dedo no meio, continua de onde ela deixou.
      if (alvoAuto === null || Math.abs(alvoAuto - caixa.scrollTop) > 3) alvoAuto = caixa.scrollTop;
      const fim = caixa.scrollHeight - caixa.clientHeight;
      if (alvoAuto >= fim - 1) return false;
      alvoAuto = Math.min(fim, alvoAuto + px);
      caixa.scrollTop = alvoAuto;
      return true;
    },

    posicao() {
      return { modo: "fluxo", bloco: blocoVisivel(), fracao: leitor.progresso().fracao };
    },

    async restaurar(posicao) {
      if (!posicao) return;
      if (posicao.modo === "fluxo" && blocos[posicao.bloco]) {
        refazerLayout(posicao.bloco);
        await esperarQuadros();
        return;
      }
      await esperarQuadros();
      calcularPaginas();
      if (typeof posicao.fracao === "number") leitor.irParaFracao(posicao.fracao);
      else if (posicao.modo === "rolagem" && typeof posicao.valor === "number") leitor.irParaFracao(posicao.valor);
    },

    async buscar(termo, opcoes) {
      limparMarcas(conteudo);
      marcas = [];
      indiceMarca = -1;
      const regex = montarRegex(termo, opcoes);
      if (!regex) return { total: 0 };
      marcas = marcarOcorrencias(conteudo, regex);
      if (modo === "paginado") calcularPaginas();
      if (marcas.length) {
        // Começa pela primeira ocorrência a partir de onde a pessoa está
        const atual = blocoVisivel();
        const inicio = marcas.findIndex((m) => Number(m.closest("[data-bloco]")?.dataset.bloco || 0) >= atual);
        leitor.irParaResultado(inicio >= 0 ? inicio : 0);
      }
      return { total: marcas.length, limite: marcas.length >= 3000 };
    },

    irParaResultado(i) {
      if (!marcas.length) return { indice: -1, total: 0 };
      indiceMarca = ((i % marcas.length) + marcas.length) % marcas.length;
      marcas.forEach((m) => m.classList.remove("busca-atual"));
      const marca = marcas[indiceMarca];
      marca.classList.add("busca-atual");
      if (modo === "paginado") {
        irParaElemento(marca, false);
      } else {
        const ref = caixa.getBoundingClientRect();
        const r = marca.getBoundingClientRect();
        caixa.scrollTo({ top: caixa.scrollTop + r.top - ref.top - caixa.clientHeight / 2, behavior: "smooth" });
      }
      return { indice: indiceMarca, total: marcas.length };
    },

    resultadoAtual: () => ({ indice: indiceMarca, total: marcas.length }),

    limparBusca() {
      limparMarcas(conteudo);
      marcas = [];
      indiceMarca = -1;
      if (modo === "paginado") calcularPaginas();
    },

    // ---------- Seleção e destaques ----------

    /** Seleção atual dentro do documento, já como âncora. null se não há seleção aqui. */
    ancoraDaSelecao() {
      const selecao = window.getSelection();
      if (!selecao || selecao.isCollapsed || !selecao.rangeCount) return null;
      const faixa = selecao.getRangeAt(0);
      if (!conteudo || !conteudo.contains(faixa.commonAncestorContainer)) return null;
      const texto = textoDaFaixa(faixa);
      if (!texto) return null;
      const blocoInicio = blocoDoNo(faixa.startContainer);
      const blocoFim = blocoDoNo(faixa.endContainer);
      const ancora = {
        tipo: "fluxo",
        blocoInicio,
        inicio: deslocamentoDe(elementoDoBloco(blocoInicio), faixa.startContainer, faixa.startOffset),
        blocoFim,
        fim: deslocamentoDe(elementoDoBloco(blocoFim), faixa.endContainer, faixa.endOffset)
      };
      return { texto, ancora, retangulo: faixa.getBoundingClientRect() };
    },

    limparSelecao() {
      const selecao = window.getSelection();
      if (selecao) selecao.removeAllRanges();
    },

    definirDestaques(lista) {
      destaques = lista.filter((d) => d.ancora && d.ancora.tipo === "fluxo");
      desenharDestaques();
      if (modo === "paginado") calcularPaginas();
    },

    irParaAncora(ancora, id) {
      const span = id !== undefined ? conteudo.querySelector(`span.destaque[data-anotacao="${id}"]`) : null;
      if (span) irParaElemento(span, false);
      else irParaBloco(Math.max(0, ancora.blocoInicio));
    },

    rotuloDaAncora(ancora) {
      let ultimo = null;
      for (const t of titulos) {
        if (t.alvo <= Math.max(0, ancora.blocoInicio)) ultimo = t;
        else break;
      }
      return ultimo ? ultimo.titulo : "";
    },

    compararAncoras(a, b) {
      return (a.blocoInicio - b.blocoInicio) || (a.inicio - b.inicio);
    },

    // ---------- Leitura em voz alta ----------

    /** Prepara a voz a partir do que está na tela. Devolve o parágrafo de início. */
    async inicioVoz() {
      const lista = montarParagrafosVoz();
      const atual = blocoVisivel();
      const i = lista.findIndex((p) => Number(p.el.dataset.bloco) >= atual);
      return i >= 0 ? i : 0;
    },

    async paragrafosVoz() {
      return montarParagrafosVoz().map((p) => p.texto);
    },

    destacarVoz(i) {
      if (elVoz) elVoz.classList.remove("voz-atual");
      elVoz = null;
      const p = montarParagrafosVoz()[i];
      if (!p) return;
      elVoz = p.el;
      elVoz.classList.add("voz-atual");
      mostrarElemento(elVoz);
    },

    async proximoTrechoVoz() {
      return false;
    },

    async trechoAnteriorVoz() {
      return false;
    },

    destruir() {
      if (observadorTamanho) observadorTamanho.disconnect();
      if (quadroPendente) cancelAnimationFrame(quadroPendente);
      cancelAnimationFrame(quadroLayout);
      if (caixa) {
        caixa.removeEventListener("click", aoClicar);
        caixa.removeEventListener("touchstart", aoTocar);
        caixa.removeEventListener("touchend", aoSoltar);
        caixa.removeEventListener("scroll", aoRolar);
        caixa.remove();
      }
    }
  };
  return leitor;
}
