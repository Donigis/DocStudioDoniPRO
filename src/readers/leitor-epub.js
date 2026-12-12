// Leitor de EPUB (epub.js). Paginado (livro) ou rolagem contínua, sumário do próprio livro,
// "localizações" para % e posição (guardadas no banco para não recalcular), busca com as mesmas opções do resto.
import ePub from "epubjs";
import urlInter from "@fontsource/inter/files/inter-latin-400-normal.woff2?url";
import urlMerriweather from "@fontsource/merriweather/files/merriweather-latin-400-normal.woff2?url";
import urlMono from "@fontsource/jetbrains-mono/files/jetbrains-mono-latin-400-normal.woff2?url";
import urlDislexia from "@fontsource/opendyslexic/files/opendyslexic-latin-400-normal.woff2?url";
import { FONTES } from "../core/config-leitura.js";
import { montarRegex } from "./busca-texto.js";
import { textoDaFaixa, CORES_DESTAQUE } from "./ancoras.js";
import { lerConfig, gravarConfig } from "../storage/banco.js";

const CARACTERES_POR_LOCALIZACAO = 1600; // ~ 270 palavras: cada "posição" é uma tela pequena

function absoluta(url) {
  return new URL(url, window.location.href).href;
}

const FONTES_CSS = `
@font-face { font-family: Inter; src: url("${absoluta(urlInter)}") format("woff2"); font-display: swap; }
@font-face { font-family: Merriweather; src: url("${absoluta(urlMerriweather)}") format("woff2"); font-display: swap; }
@font-face { font-family: "JetBrains Mono"; src: url("${absoluta(urlMono)}") format("woff2"); font-display: swap; }
@font-face { font-family: OpenDyslexic; src: url("${absoluta(urlDislexia)}") format("woff2"); font-display: swap; }`;

function cor(variavel) {
  return getComputedStyle(document.documentElement).getPropertyValue(variavel).trim();
}

function cssDoLivro(config, modo) {
  const fonte = (FONTES[config.fonte] || FONTES.serif).css;
  const alinhamento = config.alinhamento === "left" ? "left" : "justify";
  const hifen = config.hifenizar ? "auto" : "manual";
  const margem = modo === "rolagem" ? `padding: 16px ${config.margem}px 40px !important;` : "";
  return `${FONTES_CSS}
html, body { background: ${cor("--cor-fundo")} !important; color: ${cor("--cor-texto")} !important; }
body { font-size: ${config.tamanho}px !important; ${margem} }
body, p, div, span, li, blockquote, dd, dt, td, th, em, i, b, strong, a, h1, h2, h3, h4, h5, h6 {
  font-family: ${fonte} !important; letter-spacing: ${config.letras}px !important; color: inherit !important;
}
p, li, div, blockquote, dd, span { line-height: ${config.linha} !important; }
p, li, div, blockquote, dd { text-align: ${alinhamento} !important; hyphens: ${hifen} !important;
  -webkit-hyphens: ${hifen} !important; }
a, a:visited { color: ${cor("--cor-destaque")} !important; }
img, svg { max-width: 100% !important; height: auto !important; }
::selection { background: rgba(37, 99, 235, 0.35); }
.voz-atual { background: rgba(250, 204, 21, 0.32) !important; border-radius: 4px; }`;
}

/**
 * @param {{ doc: object, conteudo: object, config: object, aoMudar: () => void, aoToqueCentro: () => void,
 *           aoCarregando: (texto: string|null) => void, aoLinkExterno: (url: string) => void, posicaoInicial?: object }} ctx
 */
export async function criarLeitorEpub(ctx) {
  const livro = ePub(await ctx.conteudo.blob.arrayBuffer());
  await livro.ready;
  const navegacao = await livro.loaded.navigation;

  let area = null;
  let caixa = null;
  let rendicao = null;
  let config = { ...ctx.config };
  let modo = config.modo === "paginado" ? "paginado" : "rolagem";
  let local = null; // último "relocated"
  let localizacoesProntas = false;
  let observadorTamanho = null;
  let acumuladoAuto = 0;
  let trocandoCapitulo = false;
  let alvoAuto = null;
  let resultados = [];
  let indiceResultado = -1;
  let marcaAtual = null;
  let buscaToken = 0;
  let destruido = false;
  let destaques = []; // { id, cor, nota, ancora: { tipo: "epub", cfi } }
  let cfisDesenhados = [];
  let vozElementos = []; // parágrafos do capítulo que a voz está lendo
  let vozConteudo = null;
  const chaveLocalizacoes = `epub-loc:${ctx.doc.id}`;

  const sumarioPlano = [];
  (function achatar(itens, nivel) {
    for (const item of itens || []) {
      sumarioPlano.push({ titulo: (item.label || "").trim() || "Capítulo", nivel: Math.min(3, nivel), alvo: item.href });
      if (item.subitems && item.subitems.length) achatar(item.subitems, nivel + 1);
    }
  })(navegacao.toc, 1);

  function semAncora(href) {
    return String(href || "").split("#")[0].split("/").pop();
  }

  function aplicarEstilos() {
    if (!rendicao) return;
    const css = cssDoLivro(config, modo);
    const lista = typeof rendicao.getContents === "function" ? rendicao.getContents() : [];
    for (const conteudo of lista) {
      const docIframe = conteudo.document;
      if (!docIframe) continue;
      let estilo = docIframe.getElementById("docstudio-estilo");
      if (!estilo) {
        estilo = docIframe.createElement("style");
        estilo.id = "docstudio-estilo";
        docIframe.head.appendChild(estilo);
      }
      estilo.textContent = css;
    }
  }

  function xNaTela(evento) {
    const quadro = evento.view && evento.view.frameElement;
    const deslocamento = quadro ? quadro.getBoundingClientRect().left : 0;
    return deslocamento + evento.clientX;
  }

  function prepararConteudo(conteudo) {
    const docIframe = conteudo.document;
    const estilo = docIframe.createElement("style");
    estilo.id = "docstudio-estilo";
    estilo.textContent = cssDoLivro(config, modo);
    docIframe.head.appendChild(estilo);

    docIframe.addEventListener("selectionchange", () => {
      if (ctx.aoSelecaoMudou) ctx.aoSelecaoMudou();
    });

    let inicio = null;
    docIframe.addEventListener("touchstart", (e) => {
      if (e.touches.length === 1) inicio = { x: e.touches[0].screenX, y: e.touches[0].screenY, t: Date.now() };
    }, { passive: true });
    docIframe.addEventListener("touchend", (e) => {
      if (!inicio || modo !== "paginado") return;
      const dx = e.changedTouches[0].screenX - inicio.x;
      const dy = e.changedTouches[0].screenY - inicio.y;
      const rapido = Date.now() - inicio.t < 700;
      inicio = null;
      if (rapido && Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.3) {
        if (dx < 0) rendicao.next();
        else rendicao.prev();
      }
    }, { passive: true });
    docIframe.addEventListener("click", (e) => {
      const link = e.target.closest && e.target.closest("a[href]");
      if (link) {
        const href = link.getAttribute("href");
        if (/^https?:|^mailto:/i.test(href)) {
          e.preventDefault();
          e.stopPropagation();
          ctx.aoLinkExterno(href);
        }
        return; // links internos: o epub.js cuida
      }
      const selecao = conteudo.window.getSelection();
      if (selecao && !selecao.isCollapsed) return;
      const tocado = destaqueNoPonto(conteudo, e.clientX, e.clientY);
      if (tocado !== null && ctx.aoTocarDestaque) {
        ctx.aoTocarDestaque(tocado);
        return;
      }
      if (modo === "paginado") {
        const fx = xNaTela(e) / window.innerWidth;
        if (fx < 0.3) return rendicao.prev();
        if (fx > 0.7) return rendicao.next();
      }
      ctx.aoToqueCentro();
    });
  }

  async function criarRendicao(alvo) {
    if (rendicao) rendicao.destroy();
    caixa.innerHTML = "";
    rendicao = livro.renderTo(caixa, {
      width: "100%",
      height: "100%",
      flow: modo === "paginado" ? "paginated" : "scrolled-doc",
      // Na rolagem: um capítulo por vez (o gerenciador "continuous" põe o capítulo anterior em cima e o texto
      // pula de lugar; com "default" a posição fica exata e o fim do capítulo leva ao próximo)
      manager: "default",
      spread: "none",
      gap: Math.max(16, config.margem * 2),
      allowScriptedContent: false
    });
    rendicao.hooks.content.register(prepararConteudo);
    rendicao.on("relocated", (novo) => {
      local = novo;
      ctx.aoMudar();
    });
    rendicao.on("keyup", (e) => {
      if (e.key === "ArrowRight") leitor.proximaPagina();
      if (e.key === "ArrowLeft") leitor.paginaAnterior();
    });
    await rendicao.display(alvo || undefined);
    cfisDesenhados = [];
    desenharDestaques();
  }

  /** O epub.js desenha os destaques numa camada SVG por cima do livro (as marcas voltam ao recriar a rendição). */
  function desenharDestaques() {
    if (!rendicao) return;
    for (const cfi of cfisDesenhados) {
      try {
        rendicao.annotations.remove(cfi, "highlight");
      } catch {
        // já tinha saído
      }
    }
    cfisDesenhados = [];
    for (const d of destaques) {
      try {
        const cor = CORES_DESTAQUE[d.cor] || CORES_DESTAQUE.amarelo;
        rendicao.annotations.highlight(d.ancora.cfi, { id: d.id }, () => {}, "destaque-epub",
          { fill: cor.ponto, "fill-opacity": "0.38" });
        cfisDesenhados.push(d.ancora.cfi);
      } catch (erro) {
        console.warn("EPUB: destaque inválido", d.id, erro);
      }
    }
  }

  /** Qual destaque está debaixo do toque (coordenadas de dentro do iframe). */
  function destaqueNoPonto(conteudo, x, y) {
    for (const d of destaques) {
      let faixa = null;
      try {
        faixa = conteudo.range(d.ancora.cfi);
      } catch {
        faixa = null; // destaque de outro capítulo
      }
      if (!faixa) continue;
      for (const r of faixa.getClientRects()) {
        if (x >= r.left - 2 && x <= r.right + 2 && y >= r.top - 2 && y <= r.bottom + 2) return d.id;
      }
    }
    return null;
  }

  /** Retângulo de um elemento/faixa de dentro do iframe, em coordenadas da tela. */
  function retanguloNaTela(alvo, conteudo) {
    const r = alvo.getBoundingClientRect();
    const quadro = conteudo.window.frameElement;
    const q = quadro ? quadro.getBoundingClientRect() : { left: 0, top: 0 };
    return {
      left: r.left + q.left, right: r.right + q.left, top: r.top + q.top, bottom: r.bottom + q.top,
      width: r.width, height: r.height
    };
  }

  async function trocarCapituloVoz(passo) {
    const indice = local && local.start ? local.start.index : 0;
    let item = null;
    for (let i = indice + passo; i >= 0 && i < livro.spine.length; i += passo) {
      item = livro.spine.get(i);
      if (item && item.linear !== "no") break;
      item = null;
    }
    if (!item) return false;
    await rendicao.display(item.href);
    vozConteudo = conteudosAtuais()[0] || null;
    vozElementos = vozConteudo ? elementosDeVoz(vozConteudo.document) : [];
    return true;
  }

  function conteudosAtuais() {
    return rendicao && typeof rendicao.getContents === "function" ? rendicao.getContents() : [];
  }

  function elementosDeVoz(docIframe) {
    const seletor = "p, h1, h2, h3, h4, h5, h6, li, blockquote, pre, dd, dt, figcaption, td";
    return Array.from(docIframe.body.querySelectorAll(seletor)).filter((el) => {
      if (el.querySelector(seletor)) return false; // lido pelos filhos
      return el.textContent.trim().length > 0;
    });
  }

  async function prepararLocalizacoes() {
    try {
      const salvas = await lerConfig(chaveLocalizacoes, null);
      if (salvas) {
        livro.locations.load(salvas);
      } else {
        await livro.locations.generate(CARACTERES_POR_LOCALIZACAO);
        if (destruido) return;
        await gravarConfig(chaveLocalizacoes, livro.locations.save());
      }
      localizacoesProntas = livro.locations.length() > 0;
      ctx.aoMudar();
    } catch (erro) {
      console.warn("EPUB: não deu para calcular as posições", erro);
    }
  }

  function cfiAtual() {
    return local && local.start ? local.start.cfi : null;
  }

  const leitor = {
    tipo: "epub",
    recursos: {
      tipografia: true, paginado: true, busca: true, sumario: true, autoRolagem: true, destaques: true, voz: true
    },

    async montar(elemento) {
      area = elemento;
      caixa = document.createElement("div");
      caixa.className = "epub-caixa";
      area.appendChild(caixa);
      const inicial = ctx.posicaoInicial && ctx.posicaoInicial.modo === "epub" ? ctx.posicaoInicial.cfi : undefined;
      try {
        await criarRendicao(inicial);
      } catch (erro) {
        console.warn("EPUB: posição salva inválida, abrindo do começo", erro);
        await criarRendicao(undefined);
      }
      let larguraAnterior = caixa.clientWidth;
      let alturaAnterior = caixa.clientHeight;
      observadorTamanho = new ResizeObserver(() => {
        if (caixa.clientWidth === larguraAnterior && caixa.clientHeight === alturaAnterior) return;
        larguraAnterior = caixa.clientWidth;
        alturaAnterior = caixa.clientHeight;
        if (rendicao) rendicao.resize();
      });
      observadorTamanho.observe(caixa);
      prepararLocalizacoes(); // em segundo plano: o livro já pode ser lido
    },

    async aplicarConfig(nova) {
      const anterior = config;
      config = { ...nova };
      const novoModo = config.modo === "paginado" ? "paginado" : "rolagem";
      const precisaRecriar = novoModo !== modo || (modo === "paginado" && anterior.margem !== config.margem);
      modo = novoModo;
      if (precisaRecriar) await criarRendicao(cfiAtual());
      else aplicarEstilos();
    },

    /** Chamado pela tela quando o tema muda (as cores ficam dentro do iframe do livro). */
    aoMudarTema() {
      aplicarEstilos();
    },

    modo: () => modo,
    palavrasTotal: () => (localizacoesProntas ? livro.locations.length() * 270 : 0),

    async sumario() {
      return sumarioPlano;
    },

    irPara(alvo) {
      rendicao.display(alvo);
    },

    capituloAtual() {
      if (!local || !local.start) return "";
      const atual = semAncora(local.start.href);
      let achado = "";
      for (const item of sumarioPlano) {
        if (semAncora(item.alvo) === atual) {
          achado = item.titulo;
          break;
        }
      }
      return achado;
    },

    progresso() {
      const cfi = cfiAtual();
      if (cfi && localizacoesProntas) {
        const pos = livro.locations.locationFromCfi(cfi);
        return {
          fracao: Math.max(0, Math.min(1, livro.locations.percentageFromCfi(cfi) || 0)),
          pagina: (pos >= 0 ? pos : 0) + 1,
          total: livro.locations.length(),
          rotulo: "Posição"
        };
      }
      if (local && local.start) {
        const quantos = livro.spine.length || 1;
        const exibido = local.start.displayed || { page: 1, total: 1 };
        return {
          fracao: Math.min(1, (local.start.index + (exibido.page - 1) / Math.max(1, exibido.total)) / quantos),
          pagina: exibido.page,
          total: exibido.total,
          rotulo: "Pág. do capítulo"
        };
      }
      return { fracao: 0, pagina: 1, total: 1 };
    },

    irParaFracao(fracao) {
      const f = Math.max(0, Math.min(1, fracao));
      if (localizacoesProntas) {
        rendicao.display(livro.locations.cfiFromPercentage(f));
      } else {
        const item = livro.spine.get(Math.min(livro.spine.length - 1, Math.floor(f * livro.spine.length)));
        if (item) rendicao.display(item.href);
      }
    },

    // Na rolagem: desce/sobe uma tela; no fim (ou começo) do capítulo abre o próximo (ou o anterior)
    proximaPagina() {
      const r = modo === "rolagem" && rendicao.manager && rendicao.manager.container;
      if (r && r.scrollTop + r.clientHeight < r.scrollHeight - 4) {
        r.scrollBy({ top: r.clientHeight - 80, behavior: "smooth" });
      } else {
        rendicao.next();
      }
    },

    paginaAnterior() {
      const r = modo === "rolagem" && rendicao.manager && rendicao.manager.container;
      if (r && r.scrollTop > 4) r.scrollBy({ top: -(r.clientHeight - 80), behavior: "smooth" });
      else rendicao.prev();
    },

    avancarAuto(px) {
      acumuladoAuto += px;
      if (modo === "paginado") {
        if (acumuladoAuto >= caixa.clientHeight) {
          acumuladoAuto = 0;
          if (local && local.atEnd) return false;
          rendicao.next();
        }
        return true;
      }
      const recipiente = rendicao.manager && rendicao.manager.container;
      if (!recipiente || trocandoCapitulo) return true;
      acumuladoAuto = 0;
      // Posição alvo com fração: somar 1 px direto no scrollTop some no arredondamento em telas de alta densidade
      if (alvoAuto === null || Math.abs(alvoAuto - recipiente.scrollTop) > 3) alvoAuto = recipiente.scrollTop;
      const fim = recipiente.scrollHeight - recipiente.clientHeight;
      if (alvoAuto >= fim - 1) {
        // Fim do capítulo: abre o próximo (ou para no fim do livro)
        if (local && local.atEnd) return false;
        trocandoCapitulo = true;
        alvoAuto = null;
        Promise.resolve(rendicao.next()).finally(() => {
          trocandoCapitulo = false;
        });
        return true;
      }
      alvoAuto = Math.min(fim, alvoAuto + px);
      recipiente.scrollTop = alvoAuto;
      return true;
    },

    posicao() {
      return { modo: "epub", cfi: cfiAtual(), fracao: leitor.progresso().fracao };
    },

    async restaurar(posicao) {
      if (!posicao || posicao.modo !== "epub" || !posicao.cfi) return;
      if (posicao.cfi !== cfiAtual()) {
        try {
          await rendicao.display(posicao.cfi);
        } catch (erro) {
          console.warn("EPUB: não deu para voltar à posição salva", erro);
        }
      }
    },

    async buscar(termo, opcoes) {
      const token = ++buscaToken;
      leitor.limparBusca(false);
      buscaToken = token;
      const regex = montarRegex(termo, opcoes);
      if (!regex) return { total: 0 };
      const itens = livro.spine.spineItems || [];
      for (let i = 0; i < itens.length; i++) {
        if (token !== buscaToken || destruido) return { total: 0, cancelada: true };
        ctx.aoCarregando(`Buscando... capítulo ${i + 1} de ${itens.length}`);
        const secao = itens[i];
        try {
          await secao.load(livro.load.bind(livro));
          const docSecao = secao.document;
          if (!docSecao || !docSecao.body) continue;
          // Junta os textos guardando onde cada nó começa, para transformar o achado em CFI
          const nos = [];
          let texto = "";
          const caminhante = docSecao.createTreeWalker(docSecao.body, NodeFilter.SHOW_TEXT);
          let no;
          while ((no = caminhante.nextNode())) {
            nos.push({ no, inicio: texto.length });
            texto += no.nodeValue;
          }
          const localizar = (pos) => {
            let e = 0;
            let d = nos.length - 1;
            while (e < d) {
              const m = (e + d + 1) >> 1;
              if (nos[m].inicio <= pos) e = m;
              else d = m - 1;
            }
            return { no: nos[e].no, desloc: pos - nos[e].inicio };
          };
          regex.lastIndex = 0;
          let achado;
          while ((achado = regex.exec(texto)) && resultados.length < 2000) {
            const a = localizar(achado.index);
            const b = localizar(achado.index + achado[0].length - 1);
            const faixa = docSecao.createRange();
            faixa.setStart(a.no, a.desloc);
            faixa.setEnd(b.no, b.desloc + 1);
            resultados.push({
              cfi: secao.cfiFromRange(faixa),
              trecho: texto.slice(Math.max(0, achado.index - 40), achado.index + achado[0].length + 40)
            });
          }
        } catch (erro) {
          console.warn("EPUB: falha ao buscar no capítulo", i, erro);
        } finally {
          secao.unload();
        }
      }
      ctx.aoCarregando(null);
      if (resultados.length) await leitor.irParaResultado(0);
      return { total: resultados.length, limite: resultados.length >= 2000 };
    },

    async irParaResultado(i) {
      if (!resultados.length) return { indice: -1, total: 0 };
      indiceResultado = ((i % resultados.length) + resultados.length) % resultados.length;
      const r = resultados[indiceResultado];
      if (marcaAtual) rendicao.annotations.remove(marcaAtual, "highlight");
      await rendicao.display(r.cfi);
      rendicao.annotations.highlight(r.cfi, {}, null, "busca-epub", { fill: "orange", "fill-opacity": "0.45" });
      marcaAtual = r.cfi;
      return { indice: indiceResultado, total: resultados.length };
    },

    resultadoAtual: () => ({ indice: indiceResultado, total: resultados.length }),

    limparBusca(cancelar = true) {
      if (cancelar) buscaToken++;
      if (marcaAtual && rendicao) rendicao.annotations.remove(marcaAtual, "highlight");
      marcaAtual = null;
      resultados = [];
      indiceResultado = -1;
    },

    rendicao: () => rendicao,

    // ---------- Seleção e destaques ----------

    ancoraDaSelecao() {
      for (const conteudo of conteudosAtuais()) {
        const selecao = conteudo.window.getSelection();
        if (!selecao || selecao.isCollapsed || !selecao.rangeCount) continue;
        const faixa = selecao.getRangeAt(0);
        const texto = textoDaFaixa(faixa);
        if (!texto) continue;
        let cfi;
        try {
          cfi = conteudo.cfiFromRange(faixa);
        } catch (erro) {
          console.warn("EPUB: seleção sem CFI", erro);
          continue;
        }
        return { texto, ancora: { tipo: "epub", cfi }, retangulo: retanguloNaTela(faixa, conteudo) };
      }
      return null;
    },

    limparSelecao() {
      for (const conteudo of conteudosAtuais()) {
        const selecao = conteudo.window.getSelection();
        if (selecao) selecao.removeAllRanges();
      }
    },

    definirDestaques(lista) {
      destaques = lista.filter((d) => d.ancora && d.ancora.tipo === "epub");
      desenharDestaques();
    },

    async irParaAncora(ancora) {
      await rendicao.display(ancora.cfi);
    },

    rotuloDaAncora(ancora) {
      try {
        const item = livro.spine.get(ancora.cfi);
        if (!item) return "";
        const alvo = semAncora(item.href);
        const achado = sumarioPlano.find((s) => semAncora(s.alvo) === alvo);
        return achado ? achado.titulo : "";
      } catch {
        return "";
      }
    },

    compararAncoras(a, b) {
      try {
        return new ePub.CFI().compare(a.cfi, b.cfi);
      } catch {
        return 0;
      }
    },

    // ---------- Leitura em voz alta (um "trecho" = um capítulo) ----------

    async inicioVoz() {
      vozConteudo = conteudosAtuais()[0] || null;
      vozElementos = vozConteudo ? elementosDeVoz(vozConteudo.document) : [];
      const tela = caixa.getBoundingClientRect();
      const i = vozElementos.findIndex((el) => {
        const r = retanguloNaTela(el, vozConteudo);
        return r.right > tela.left + 2 && r.bottom > tela.top + 10;
      });
      return Math.max(0, i);
    },

    async paragrafosVoz() {
      if (!vozConteudo || !vozConteudo.document) await leitor.inicioVoz();
      return vozElementos.map((el) => el.textContent.replace(/\s+/g, " ").trim());
    },

    async destacarVoz(i) {
      if (!vozConteudo || !vozConteudo.document) return;
      vozConteudo.document.querySelectorAll(".voz-atual").forEach((el) => el.classList.remove("voz-atual"));
      const el = vozElementos[i];
      if (!el) return;
      el.classList.add("voz-atual");
      const tela = caixa.getBoundingClientRect();
      const r = retanguloNaTela(el, vozConteudo);
      const visivel = r.left >= tela.left - 2 && r.left < tela.right - 2 && r.top >= tela.top && r.bottom <= tela.bottom - 100;
      if (visivel) return;
      const recipiente = rendicao.manager && rendicao.manager.container;
      if (modo === "rolagem" && recipiente) {
        recipiente.scrollTo({ top: recipiente.scrollTop + r.top - tela.top - 60, behavior: "smooth" });
      } else {
        await rendicao.display(vozConteudo.cfiFromNode(el));
      }
    },

    async proximoTrechoVoz() {
      return trocarCapituloVoz(1);
    },

    async trechoAnteriorVoz() {
      return trocarCapituloVoz(-1);
    },

    destruir() {
      destruido = true;
      buscaToken++;
      if (observadorTamanho) observadorTamanho.disconnect();
      try {
        livro.destroy();
      } catch (erro) {
        console.warn("EPUB: erro ao fechar", erro);
      }
      if (caixa) caixa.remove();
    }
  };
  return leitor;
}
