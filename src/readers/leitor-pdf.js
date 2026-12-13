// Leitor de PDF (pdf.js 4, build "legacy" para funcionar em WebViews de Androids mais antigos).
// Desenha só as páginas perto da tela (economiza memória), com camada de texto para selecionar e buscar.
import * as pdfjsLib from "pdfjs-dist/legacy/build/pdf.mjs";
import urlWorker from "pdfjs-dist/legacy/build/pdf.worker.min.mjs?url";
import { montarRegex, marcarOcorrencias, limparMarcas, contarNoTexto } from "./busca-texto.js";
import {
  deslocamentoDe, faixaDeDeslocamentos, envolverFaixa, removerDestaques, textoDaFaixa
} from "./ancoras.js";
import { comPrazo } from "../core/util.js";

pdfjsLib.GlobalWorkerOptions.workerSrc = urlWorker;

// O pdf.js lê o PDF num "worker" (programa à parte). Em alguns WebViews do Android o worker carrega mas nunca
// responde, e o pdf.js espera para sempre (a tela ficava em "Abrindo documento..."). Por isso: prazo curto para o
// worker responder; se não responder, o mesmo código roda na página (mais lento, mas abre) e o app lembra disso.
const ESPERA_WORKER_MS = 8000;
const ESPERA_ABRIR_MS = 120000;
const CHAVE_SEM_WORKER = "docstudio:pdf-sem-worker";

function lembrarSemWorker(valor) {
  try {
    if (valor) localStorage.setItem(CHAVE_SEM_WORKER, String(Date.now()));
    else localStorage.removeItem(CHAVE_SEM_WORKER);
  } catch {
    // sem localStorage: só tenta o worker de novo da próxima vez
  }
}

function deveIrSemWorker() {
  try {
    const quando = Number(localStorage.getItem(CHAVE_SEM_WORKER) || 0);
    // Tenta o worker de novo depois de 7 dias (o WebView do Android se atualiza pela Play Store)
    return quando > 0 && Date.now() - quando < 7 * 24 * 3600 * 1000;
  } catch {
    return false;
  }
}

async function ligarModoSemWorker() {
  // Com globalThis.pdfjsWorker definido, o pdf.js usa o "worker falso" (na própria página)
  if (!globalThis.pdfjsWorker) globalThis.pdfjsWorker = await import(/* @vite-ignore */ urlWorker);
}

/** Worker pronto para usar: o de verdade se responder a tempo; se não, o da página. */
async function obterWorker(aoCarregando) {
  if (deveIrSemWorker()) await ligarModoSemWorker();
  if (!globalThis.pdfjsWorker) {
    const worker = new pdfjsLib.PDFWorker();
    try {
      await comPrazo(worker.promise, ESPERA_WORKER_MS, "O worker do pdf.js não respondeu");
      return { worker, semWorker: false };
    } catch (erro) {
      console.warn("Abrindo o PDF sem worker:", erro);
      worker.destroy();
      lembrarSemWorker(true);
      if (aoCarregando) aoCarregando("Abrindo de outro jeito (pode demorar um pouco)...");
      await ligarModoSemWorker();
    }
  }
  const naPagina = new pdfjsLib.PDFWorker();
  await comPrazo(naPagina.promise, 30000, "O leitor de PDF não conseguiu iniciar neste aparelho");
  return { worker: naPagina, semWorker: true };
}

const MAX_PIXELS_CANVAS = 12_000_000; // limite por página (celulares fracos travam com canvas gigantes)
const DISTANCIA_LIBERAR = 6; // páginas mais longe que isso perdem o desenho
const ZOOM_MIN = 0.5;
const ZOOM_MAX = 5;

/**
 * @param {{ doc: object, conteudo: object, config: object, aoMudar: () => void, aoToqueCentro: () => void,
 *           aoCarregando: (texto: string|null) => void }} ctx
 */
export async function criarLeitorPdf(ctx) {
  const dados = new Uint8Array(await ctx.conteudo.blob.arrayBuffer());
  const base = new URL("./", window.location.href).href;
  const { worker } = await obterWorker(ctx.aoCarregando);
  const tarefa = pdfjsLib.getDocument({
    data: dados,
    worker,
    cMapUrl: `${base}pdfjs/cmaps/`,
    cMapPacked: true,
    standardFontDataUrl: `${base}pdfjs/standard_fonts/`,
    // Fontes e cmaps buscados pela página, não pelo worker: no Android o servidor interno do app só atende
    // pedidos feitos pela página
    useWorkerFetch: false,
    isEvalSupported: false,
    enableXfa: false
  });
  let pdf;
  try {
    pdf = await comPrazo(tarefa.promise, ESPERA_ABRIR_MS,
      "O PDF não abriu em 2 minutos. Ele pode ser grande demais para este aparelho.");
  } catch (erro) {
    tarefa.destroy().catch(() => {});
    worker.destroy();
    if (erro && erro.name === "PasswordException") throw new Error("Este PDF tem senha. Ainda não abro PDF com senha.");
    if (erro && erro.name === "InvalidPDFException") throw new Error("O arquivo está danificado ou não é um PDF.");
    throw erro;
  }
  const total = pdf.numPages;

  let area = null;
  let caixa = null;
  let trilho = null; // div que recebe o "zoom de pinça" provisório
  let paginas = []; // { el, desenhada: escala|null, tarefa, textLayer, largura, altura }
  let proporcao = 1.4142; // altura/largura da página 1 (as outras se ajustam ao desenhar)
  const proporcoes = new Map();
  let zoom = 1;
  let modo = ctx.config.modo === "paginado" ? "paginado" : "rolagem";
  let paginaAtual = 1;
  let observador = null;
  let observadorTamanho = null;
  let quadroPendente = 0;
  let acumuladoAuto = 0;
  const textos = new Map(); // página -> texto puro (busca)
  const conteudosTexto = new Map(); // página -> textContent (camada de texto)
  let regexBusca = null;
  let resultados = []; // { pagina, n }
  let indiceResultado = -1;
  let buscaToken = 0;
  let pinca = null;
  let toqueInicio = null;
  let sumarioCache = null;
  let palavrasPorPagina = 0;
  let alvoAuto = null;
  let destaques = []; // { id, cor, nota, ancora: { tipo: "pdf", pagina, inicio, fim } }
  let vozPagina = 1; // página que a voz está lendo
  const paragrafosPorPagina = new Map(); // página -> [{ texto, k0, k1 }] (k = índice do pedaço de texto)
  let vozAtual = null; // { pagina, k0, k1 }

  function avisarMudanca() {
    if (quadroPendente) return;
    quadroPendente = requestAnimationFrame(() => {
      quadroPendente = 0;
      paginaAtual = calcularPaginaAtual();
      ctx.aoMudar();
    });
  }

  // ------------------------------------------------------------------------------------------------------------
  // TAMANHOS
  // ------------------------------------------------------------------------------------------------------------

  function recuos() {
    const estilo = getComputedStyle(caixa);
    return {
      topo: parseFloat(estilo.paddingTop) || 0,
      baixo: parseFloat(estilo.paddingBottom) || 0,
      lados: (parseFloat(estilo.paddingLeft) || 0) + (parseFloat(estilo.paddingRight) || 0)
    };
  }

  function larguraDaPagina(numero) {
    const r = recuos();
    const disponivel = Math.min(caixa.clientWidth - r.lados, 1100);
    const prop = proporcoes.get(numero) || proporcao;
    if (modo === "paginado") {
      const alturaUtil = caixa.clientHeight - r.topo - r.baixo;
      return Math.max(120, Math.min(disponivel, alturaUtil / prop) * zoom);
    }
    return Math.max(120, disponivel * zoom);
  }

  function dimensionar(numero) {
    const p = paginas[numero - 1];
    const largura = larguraDaPagina(numero);
    const altura = largura * (proporcoes.get(numero) || proporcao);
    p.largura = largura;
    p.altura = altura;
    p.el.style.width = `${largura}px`;
    p.el.style.height = `${altura}px`;
  }

  function dimensionarTodas() {
    for (let i = 1; i <= total; i++) dimensionar(i);
  }

  // ------------------------------------------------------------------------------------------------------------
  // DESENHO
  // ------------------------------------------------------------------------------------------------------------

  async function obterConteudoTexto(numero, pagina) {
    if (!conteudosTexto.has(numero)) {
      const pg = pagina || (await pdf.getPage(numero));
      conteudosTexto.set(numero, await pg.getTextContent());
    }
    return conteudosTexto.get(numero);
  }

  async function textoDaPagina(numero) {
    if (!textos.has(numero)) {
      const tc = await obterConteudoTexto(numero);
      textos.set(numero, tc.items.map((it) => (it.str || "") + (it.hasEOL ? "\n" : "")).join(""));
    }
    return textos.get(numero);
  }

  function liberar(numero) {
    const p = paginas[numero - 1];
    if (!p || !p.desenhada) return;
    if (p.tarefa) p.tarefa.cancel();
    p.el.querySelectorAll("canvas, .textLayer").forEach((n) => n.remove());
    p.desenhada = null;
    p.textLayer = null;
    p.pedacos = null;
  }

  async function desenhar(numero) {
    const p = paginas[numero - 1];
    if (!p) return;
    const larguraCss = p.largura;
    if (p.desenhada === larguraCss || p.desenhando === larguraCss) return;
    p.desenhando = larguraCss;
    try {
      const pagina = await pdf.getPage(numero);
      const vp1 = pagina.getViewport({ scale: 1 });
      const prop = vp1.height / vp1.width;
      if (Math.abs(prop - (proporcoes.get(numero) || proporcao)) > 0.01) {
        proporcoes.set(numero, prop);
        dimensionar(numero);
      }
      const escalaCss = p.largura / vp1.width;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      let escalaDesenho = escalaCss * dpr;
      const pixels = vp1.width * vp1.height * escalaDesenho * escalaDesenho;
      if (pixels > MAX_PIXELS_CANVAS) escalaDesenho *= Math.sqrt(MAX_PIXELS_CANVAS / pixels);

      const vpDesenho = pagina.getViewport({ scale: escalaDesenho });
      const canvas = document.createElement("canvas");
      canvas.width = Math.floor(vpDesenho.width);
      canvas.height = Math.floor(vpDesenho.height);
      if (p.tarefa) p.tarefa.cancel();
      p.tarefa = pagina.render({ canvasContext: canvas.getContext("2d", { alpha: false }), viewport: vpDesenho });
      await p.tarefa.promise;
      p.tarefa = null;
      if (p.desenhando !== larguraCss) return; // o zoom mudou no meio: outro desenho assume

      p.el.querySelectorAll("canvas, .textLayer").forEach((n) => n.remove());
      p.el.appendChild(canvas);

      const camada = document.createElement("div");
      camada.className = "textLayer";
      camada.style.setProperty("--scale-factor", String(escalaCss));
      p.el.appendChild(camada);
      const tl = new pdfjsLib.TextLayer({
        textContentSource: await obterConteudoTexto(numero, pagina),
        container: camada,
        viewport: pagina.getViewport({ scale: escalaCss })
      });
      await tl.render();
      p.textLayer = camada;
      p.pedacos = tl.textDivs; // um span por pedaço de texto, na mesma ordem do getTextContent
      p.desenhada = larguraCss;
      desenharDestaquesPagina(numero);
      if (regexBusca) marcarPagina(numero);
      if (vozAtual && vozAtual.pagina === numero) pintarVoz();
    } catch (erro) {
      if (erro && erro.name === "RenderingCancelledException") return;
      console.error(`PDF: falha ao desenhar a página ${numero}`, erro);
    } finally {
      if (p.desenhando === larguraCss) p.desenhando = null;
    }
  }

  function aoVerPaginas(entradas) {
    for (const entrada of entradas) {
      if (entrada.isIntersecting) desenhar(Number(entrada.target.dataset.pagina));
    }
    const atual = calcularPaginaAtual();
    paginas.forEach((p, i) => {
      if (p.desenhada && Math.abs(i + 1 - atual) > DISTANCIA_LIBERAR) liberar(i + 1);
    });
  }

  function calcularPaginaAtual() {
    if (!paginas.length) return 1;
    const meio = caixa.scrollTop + caixa.clientHeight / 2;
    let esquerda = 0;
    let direita = paginas.length - 1;
    while (esquerda < direita) {
      const m = (esquerda + direita + 1) >> 1;
      if (paginas[m].el.offsetTop <= meio) esquerda = m;
      else direita = m - 1;
    }
    return esquerda + 1;
  }

  function irParaPagina(numero, dentro = 0, suave = false) {
    const n = Math.max(1, Math.min(total, numero));
    const p = paginas[n - 1];
    const { topo } = recuos();
    let alvo = p.el.offsetTop - topo + dentro * p.altura;
    if (modo === "paginado") alvo = p.el.offsetTop - (caixa.clientHeight - p.altura) / 2;
    caixa.scrollTo({ top: Math.max(0, alvo), behavior: suave ? "smooth" : "auto" });
    paginaAtual = n;
    avisarMudanca();
  }

  function refazerLayout() {
    const atual = calcularPaginaAtual();
    const p = paginas[atual - 1];
    const { topo } = recuos();
    const dentro = p && p.altura ? (caixa.scrollTop + topo - p.el.offsetTop) / p.altura : 0;
    caixa.classList.toggle("pdf-paginado", modo === "paginado");
    dimensionarTodas();
    irParaPagina(atual, modo === "paginado" ? 0 : Math.max(0, Math.min(1, dentro)));
    // Redesenha as visíveis no novo tamanho
    for (let i = Math.max(1, atual - 1); i <= Math.min(total, atual + 2); i++) desenhar(i);
  }

  function definirZoom(novo) {
    zoom = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, novo));
    refazerLayout();
  }

  // ------------------------------------------------------------------------------------------------------------
  // BUSCA
  // ------------------------------------------------------------------------------------------------------------

  function marcarPagina(numero) {
    const p = paginas[numero - 1];
    if (!p || !p.textLayer || !regexBusca) return [];
    limparMarcas(p.textLayer);
    const marcas = marcarOcorrencias(p.textLayer, regexBusca);
    const atual = resultados[indiceResultado];
    if (atual && atual.pagina === numero && marcas.length) {
      (marcas[atual.n] || marcas[0]).classList.add("busca-atual");
    }
    return marcas;
  }

  // ------------------------------------------------------------------------------------------------------------
  // DESTAQUES E VOZ
  // ------------------------------------------------------------------------------------------------------------

  function desenharDestaquesPagina(numero) {
    const p = paginas[numero - 1];
    if (!p || !p.textLayer) return;
    removerDestaques(p.textLayer);
    for (const d of destaques) {
      if (d.ancora.pagina !== numero) continue;
      const faixa = faixaDeDeslocamentos(p.textLayer, d.ancora.inicio, p.textLayer, d.ancora.fim);
      if (faixa) envolverFaixa(faixa, { id: d.id, cor: d.cor, temNota: Boolean(d.nota) });
    }
  }

  /** Junta os pedaços de texto da página em parágrafos (fim de frase no fim da linha fecha o parágrafo). */
  async function paragrafosDaPagina(numero) {
    if (paragrafosPorPagina.has(numero)) return paragrafosPorPagina.get(numero);
    const tc = await obterConteudoTexto(numero);
    const itens = tc.items.filter((it) => it.str !== undefined);
    const lista = [];
    let texto = "";
    let k0 = 0;
    itens.forEach((it, k) => {
      let pedaco = it.str;
      if (it.hasEOL) {
        // "pala-" no fim da linha + "vra" na próxima = "palavra"
        pedaco = /[\p{L}]-$/u.test(pedaco) ? pedaco.slice(0, -1) : `${pedaco} `;
      }
      texto += pedaco;
      const limpo = texto.replace(/\s+/g, " ").trim();
      const fimDeFrase = /[.!?:;…]["”»')]?$/.test(limpo);
      if ((it.hasEOL && fimDeFrase && limpo.length > 40) || limpo.length > 900 || k === itens.length - 1) {
        if (limpo) lista.push({ texto: limpo, k0, k1: k });
        texto = "";
        k0 = k + 1;
      }
    });
    paragrafosPorPagina.set(numero, lista);
    return lista;
  }

  function apagarVoz() {
    paginas.forEach((p) => p.textLayer && p.textLayer.querySelectorAll(".voz-atual")
      .forEach((el) => el.classList.remove("voz-atual")));
  }

  function pintarVoz() {
    apagarVoz();
    if (!vozAtual) return null;
    const p = paginas[vozAtual.pagina - 1];
    if (!p || !p.pedacos) return null;
    let primeiro = null;
    for (let k = vozAtual.k0; k <= vozAtual.k1; k++) {
      const el = p.pedacos[k];
      if (!el) continue;
      el.classList.add("voz-atual");
      if (!primeiro && el.textContent.trim()) primeiro = el;
    }
    return primeiro;
  }

  // ------------------------------------------------------------------------------------------------------------
  // TOQUES E PINÇA
  // ------------------------------------------------------------------------------------------------------------

  function distancia(t) {
    return Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
  }

  function aoTocar(e) {
    if (e.touches.length === 2) {
      pinca = { inicio: distancia(e.touches), fator: 1 };
      toqueInicio = null;
    } else if (e.touches.length === 1) {
      toqueInicio = { x: e.touches[0].clientX, y: e.touches[0].clientY, t: Date.now() };
    }
  }

  function aoMover(e) {
    if (!pinca || e.touches.length !== 2) return;
    e.preventDefault();
    pinca.fator = Math.max(ZOOM_MIN / zoom, Math.min(ZOOM_MAX / zoom, distancia(e.touches) / pinca.inicio));
    trilho.style.transformOrigin = `50% ${caixa.scrollTop + caixa.clientHeight / 2}px`;
    trilho.style.transform = `scale(${pinca.fator})`;
  }

  function aoSoltar(e) {
    if (pinca && e.touches.length < 2) {
      const fator = pinca.fator;
      pinca = null;
      trilho.style.transform = "";
      if (Math.abs(fator - 1) > 0.03) definirZoom(zoom * fator);
      return;
    }
    if (toqueInicio && modo === "paginado" && zoom <= 1.01) {
      const dx = e.changedTouches[0].clientX - toqueInicio.x;
      const dy = e.changedTouches[0].clientY - toqueInicio.y;
      if (Date.now() - toqueInicio.t < 700 && Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.3) {
        irParaPagina(paginaAtual + (dx < 0 ? 1 : -1), 0, true);
      }
    }
    toqueInicio = null;
  }

  function aoClicar(e) {
    const selecao = window.getSelection();
    if (selecao && !selecao.isCollapsed) return;
    const destaque = e.target.closest("span.destaque");
    if (destaque && ctx.aoTocarDestaque) {
      ctx.aoTocarDestaque(Number(destaque.dataset.anotacao));
      return;
    }
    if (modo === "paginado") {
      const fx = e.clientX / window.innerWidth;
      if (fx < 0.3) return irParaPagina(paginaAtual - 1, 0, true);
      if (fx > 0.7) return irParaPagina(paginaAtual + 1, 0, true);
    }
    ctx.aoToqueCentro();
  }

  function aoRodaComCtrl(e) {
    if (!e.ctrlKey) return;
    e.preventDefault();
    definirZoom(zoom * (e.deltaY < 0 ? 1.1 : 0.9));
  }

  // ------------------------------------------------------------------------------------------------------------
  // INTERFACE PÚBLICA
  // ------------------------------------------------------------------------------------------------------------

  const leitor = {
    tipo: "pdf",
    recursos: {
      tipografia: false, paginado: true, busca: true, sumario: true, autoRolagem: true, destaques: true, voz: true
    },

    async montar(elemento) {
      area = elemento;
      caixa = document.createElement("div");
      caixa.className = "pdf-rolagem";
      caixa.style.touchAction = "pan-x pan-y";
      trilho = document.createElement("div");
      caixa.appendChild(trilho);
      area.appendChild(caixa);

      const primeira = await pdf.getPage(1);
      const vp = primeira.getViewport({ scale: 1 });
      proporcao = vp.height / vp.width;
      proporcoes.set(1, proporcao);

      const fragmento = document.createDocumentFragment();
      paginas = [];
      for (let i = 1; i <= total; i++) {
        const el = document.createElement("div");
        el.className = "pdf-pagina";
        el.dataset.pagina = String(i);
        el.innerHTML = `<span class="pdf-numero">${i}</span>`;
        fragmento.appendChild(el);
        paginas.push({ el, desenhada: null, desenhando: null, tarefa: null, textLayer: null, largura: 0, altura: 0 });
      }
      trilho.appendChild(fragmento);
      caixa.classList.toggle("pdf-paginado", modo === "paginado");
      dimensionarTodas();

      observador = new IntersectionObserver(aoVerPaginas, { root: caixa, rootMargin: "150% 0px" });
      paginas.forEach((p) => observador.observe(p.el));
      caixa.addEventListener("scroll", avisarMudanca, { passive: true });
      caixa.addEventListener("click", aoClicar);
      caixa.addEventListener("touchstart", aoTocar, { passive: true });
      caixa.addEventListener("touchmove", aoMover, { passive: false });
      caixa.addEventListener("touchend", aoSoltar, { passive: true });
      caixa.addEventListener("wheel", aoRodaComCtrl, { passive: false });

      let larguraAnterior = caixa.clientWidth;
      let alturaAnterior = caixa.clientHeight;
      observadorTamanho = new ResizeObserver(() => {
        if (caixa.clientWidth === larguraAnterior && caixa.clientHeight === alturaAnterior) return;
        larguraAnterior = caixa.clientWidth;
        alturaAnterior = caixa.clientHeight;
        refazerLayout();
      });
      observadorTamanho.observe(caixa);

      // Estimativa de palavras por página (para o "tempo restante") com as 3 primeiras páginas
      const amostra = Math.min(3, total);
      let soma = 0;
      for (let i = 1; i <= amostra; i++) soma += ((await textoDaPagina(i)).match(/\S+/g) || []).length;
      palavrasPorPagina = soma / amostra;
      // Carrega o sumário em segundo plano para o nome do capítulo aparecer no topo
      leitor.sumario().then(avisarMudanca).catch(() => {});
    },

    aplicarConfig(nova) {
      const novoModo = nova.modo === "paginado" ? "paginado" : "rolagem";
      if (novoModo !== modo) {
        modo = novoModo;
        zoom = 1;
        refazerLayout();
      }
    },

    modo: () => modo,
    palavrasTotal: () => Math.round(palavrasPorPagina * total),

    extras() {
      return [
        { icone: "zoom-out", rotulo: "Diminuir", acao: () => definirZoom(zoom / 1.25) },
        { icone: "maximize-2", rotulo: "Ajustar à tela", acao: () => definirZoom(1) },
        { icone: "zoom-in", rotulo: "Aumentar", acao: () => definirZoom(zoom * 1.25) }
      ];
    },

    async sumario() {
      if (sumarioCache) return sumarioCache;
      const itens = [];
      try {
        const contorno = await pdf.getOutline();
        async function percorrer(lista, nivel) {
          for (const item of lista || []) {
            let pagina = null;
            try {
              const destino = typeof item.dest === "string" ? await pdf.getDestination(item.dest) : item.dest;
              if (Array.isArray(destino) && destino[0]) {
                pagina = typeof destino[0] === "number" ? destino[0] + 1 : (await pdf.getPageIndex(destino[0])) + 1;
              }
            } catch {
              pagina = null;
            }
            if (pagina) itens.push({ titulo: item.title || `Página ${pagina}`, nivel: Math.min(3, nivel), alvo: pagina });
            if (item.items && item.items.length) await percorrer(item.items, nivel + 1);
          }
        }
        await percorrer(contorno, 1);
      } catch (erro) {
        console.warn("PDF sem sumário legível:", erro);
      }
      if (!itens.length) {
        for (let i = 1; i <= total; i++) itens.push({ titulo: `Página ${i}`, nivel: 1, alvo: i });
        sumarioCache = itens.map((it) => ({ ...it, soPaginas: true }));
      } else {
        sumarioCache = itens;
      }
      return sumarioCache;
    },

    irPara(alvo) {
      irParaPagina(Number(alvo));
    },

    capituloAtual() {
      if (!sumarioCache || sumarioCache[0]?.soPaginas) return "";
      let ultimo = "";
      for (const item of sumarioCache) {
        if (item.alvo <= paginaAtual) ultimo = item.titulo;
      }
      return ultimo;
    },

    progresso() {
      const max = caixa.scrollHeight - caixa.clientHeight;
      return {
        fracao: max > 0 ? Math.min(1, caixa.scrollTop / max) : 1,
        pagina: paginaAtual,
        total
      };
    },

    irParaFracao(fracao) {
      const f = Math.max(0, Math.min(1, fracao));
      if (modo === "paginado") irParaPagina(Math.round(f * (total - 1)) + 1);
      else caixa.scrollTop = f * (caixa.scrollHeight - caixa.clientHeight);
    },

    proximaPagina() {
      irParaPagina(paginaAtual + 1, 0, true);
    },

    paginaAnterior() {
      irParaPagina(paginaAtual - 1, 0, true);
    },

    avancarAuto(px) {
      acumuladoAuto += px;
      if (modo === "paginado") {
        const p = paginas[paginaAtual - 1];
        if (acumuladoAuto >= (p ? p.altura : caixa.clientHeight)) {
          acumuladoAuto = 0;
          if (paginaAtual >= total) return false;
          irParaPagina(paginaAtual + 1, 0, true);
        }
        return true;
      }
      acumuladoAuto = 0;
      // Posição alvo com fração: somar 1 px direto no scrollTop some no arredondamento em telas de alta densidade
      if (alvoAuto === null || Math.abs(alvoAuto - caixa.scrollTop) > 3) alvoAuto = caixa.scrollTop;
      const fim = caixa.scrollHeight - caixa.clientHeight;
      if (alvoAuto >= fim - 1) return false;
      alvoAuto = Math.min(fim, alvoAuto + px);
      caixa.scrollTop = alvoAuto;
      return true;
    },

    posicao() {
      const atual = calcularPaginaAtual();
      const p = paginas[atual - 1];
      const { topo } = recuos();
      const dentro = p && p.altura ? (caixa.scrollTop + topo - p.el.offsetTop) / p.altura : 0;
      return { modo: "pdf", pagina: atual, dentro: Math.max(0, Math.min(1, dentro)), fracao: leitor.progresso().fracao };
    },

    async restaurar(posicao) {
      if (!posicao) return;
      if (posicao.modo === "pdf" && posicao.pagina) irParaPagina(posicao.pagina, posicao.dentro || 0);
      else if (typeof posicao.fracao === "number") leitor.irParaFracao(posicao.fracao);
    },

    async buscar(termo, opcoes) {
      const token = ++buscaToken;
      paginas.forEach((p) => p.textLayer && limparMarcas(p.textLayer));
      resultados = [];
      indiceResultado = -1;
      regexBusca = montarRegex(termo, opcoes);
      if (!regexBusca) return { total: 0 };
      for (let i = 1; i <= total; i++) {
        if (token !== buscaToken) return { total: 0, cancelada: true };
        if (i % 10 === 1 && total > 20) ctx.aoCarregando(`Buscando... página ${i} de ${total}`);
        const n = contarNoTexto(await textoDaPagina(i), regexBusca);
        for (let k = 0; k < n; k++) resultados.push({ pagina: i, n: k });
      }
      ctx.aoCarregando(null);
      paginas.forEach((p, i) => p.textLayer && marcarPagina(i + 1));
      if (resultados.length) {
        const inicio = resultados.findIndex((r) => r.pagina >= paginaAtual);
        await leitor.irParaResultado(inicio >= 0 ? inicio : 0);
      }
      return { total: resultados.length };
    },

    async irParaResultado(i) {
      if (!resultados.length) return { indice: -1, total: 0 };
      indiceResultado = ((i % resultados.length) + resultados.length) % resultados.length;
      const r = resultados[indiceResultado];
      paginas.forEach((p) => p.textLayer && p.textLayer.querySelectorAll(".busca-atual")
        .forEach((m) => m.classList.remove("busca-atual")));
      irParaPagina(r.pagina);
      await desenhar(r.pagina);
      const marcas = marcarPagina(r.pagina);
      const marca = marcas[r.n] || marcas[0];
      if (marca) {
        const ref = caixa.getBoundingClientRect();
        const pos = marca.getBoundingClientRect();
        caixa.scrollTo({ top: caixa.scrollTop + pos.top - ref.top - caixa.clientHeight / 2 });
      }
      return { indice: indiceResultado, total: resultados.length, pagina: r.pagina };
    },

    resultadoAtual: () => ({ indice: indiceResultado, total: resultados.length }),

    limparBusca() {
      buscaToken++;
      regexBusca = null;
      resultados = [];
      indiceResultado = -1;
      paginas.forEach((p) => p.textLayer && limparMarcas(p.textLayer));
    },

    // ---------- Seleção e destaques ----------

    ancoraDaSelecao() {
      const selecao = window.getSelection();
      if (!selecao || selecao.isCollapsed || !selecao.rangeCount) return null;
      const faixa = selecao.getRangeAt(0);
      if (!caixa || !caixa.contains(faixa.commonAncestorContainer)) return null;
      const elInicio = (faixa.startContainer.nodeType === 1 ? faixa.startContainer : faixa.startContainer.parentElement);
      const paginaEl = elInicio && elInicio.closest(".pdf-pagina");
      if (!paginaEl) return null;
      const pagina = Number(paginaEl.dataset.pagina);
      const camada = paginas[pagina - 1].textLayer;
      if (!camada || !camada.contains(faixa.startContainer)) return null;
      // Seleção que passa para a página seguinte: o destaque vai só até o fim desta página
      const fim = camada.contains(faixa.endContainer)
        ? deslocamentoDe(camada, faixa.endContainer, faixa.endOffset)
        : camada.textContent.length;
      const inicio = deslocamentoDe(camada, faixa.startContainer, faixa.startOffset);
      const texto = textoDaFaixa(faixa);
      if (!texto || fim <= inicio) return null;
      return { texto, ancora: { tipo: "pdf", pagina, inicio, fim }, retangulo: faixa.getBoundingClientRect() };
    },

    limparSelecao() {
      const selecao = window.getSelection();
      if (selecao) selecao.removeAllRanges();
    },

    definirDestaques(lista) {
      destaques = lista.filter((d) => d.ancora && d.ancora.tipo === "pdf");
      paginas.forEach((p, i) => p.textLayer && desenharDestaquesPagina(i + 1));
    },

    async irParaAncora(ancora, id) {
      irParaPagina(ancora.pagina);
      await desenhar(ancora.pagina);
      const camada = paginas[ancora.pagina - 1].textLayer;
      const span = camada && id !== undefined ? camada.querySelector(`span.destaque[data-anotacao="${id}"]`) : null;
      if (span && modo !== "paginado") {
        const ref = caixa.getBoundingClientRect();
        const r = span.getBoundingClientRect();
        caixa.scrollTo({ top: caixa.scrollTop + r.top - ref.top - caixa.clientHeight / 3 });
      }
    },

    rotuloDaAncora(ancora) {
      let capitulo = "";
      if (sumarioCache && !sumarioCache[0]?.soPaginas) {
        for (const item of sumarioCache) if (item.alvo <= ancora.pagina) capitulo = item.titulo;
      }
      return capitulo ? `${capitulo} • pág. ${ancora.pagina}` : `Página ${ancora.pagina}`;
    },

    compararAncoras(a, b) {
      return (a.pagina - b.pagina) || (a.inicio - b.inicio);
    },

    // ---------- Leitura em voz alta (um "trecho" = uma página) ----------

    async inicioVoz() {
      vozPagina = paginaAtual;
      const lista = await paragrafosDaPagina(vozPagina);
      const p = paginas[vozPagina - 1];
      if (!p || !p.pedacos || modo === "paginado") return 0;
      // Primeiro parágrafo que aparece na tela (a pessoa pode estar no meio da página)
      const topo = caixa.getBoundingClientRect().top + recuos().topo;
      const i = lista.findIndex((par) => {
        const el = p.pedacos[par.k1];
        return el && el.getBoundingClientRect().bottom > topo;
      });
      return Math.max(0, i);
    },

    async paragrafosVoz() {
      return (await paragrafosDaPagina(vozPagina)).map((p) => p.texto);
    },

    async destacarVoz(i) {
      const lista = paragrafosPorPagina.get(vozPagina) || [];
      const par = lista[i];
      if (!par) {
        vozAtual = null;
        apagarVoz();
        return;
      }
      vozAtual = { pagina: vozPagina, k0: par.k0, k1: par.k1 };
      if (calcularPaginaAtual() !== vozPagina) irParaPagina(vozPagina);
      await desenhar(vozPagina);
      const el = pintarVoz();
      if (el && modo !== "paginado") {
        const ref = caixa.getBoundingClientRect();
        const r = el.getBoundingClientRect();
        if (r.top < ref.top + recuos().topo || r.bottom > ref.bottom - 120) {
          caixa.scrollTo({ top: caixa.scrollTop + r.top - ref.top - caixa.clientHeight / 3, behavior: "smooth" });
        }
      }
    },

    async proximoTrechoVoz() {
      if (vozPagina >= total) return false;
      vozPagina += 1;
      return true;
    },

    async trechoAnteriorVoz() {
      if (vozPagina <= 1) return false;
      vozPagina -= 1;
      return true;
    },

    /** Texto de todas as páginas (para "Extrair texto para editar" e leitura em voz alta). */
    async textoCompleto(aoAndar) {
      const partes = [];
      for (let i = 1; i <= total; i++) {
        if (aoAndar) aoAndar(i, total);
        partes.push(await textoDaPagina(i));
      }
      return partes;
    },

    destruir() {
      buscaToken++;
      if (observador) observador.disconnect();
      if (observadorTamanho) observadorTamanho.disconnect();
      if (quadroPendente) cancelAnimationFrame(quadroPendente);
      paginas.forEach((p) => p.tarefa && p.tarefa.cancel());
      if (caixa) caixa.remove();
      pdf.destroy();
      worker.destroy(); // worker passado no getDocument não é fechado junto com o documento
    }
  };
  return leitor;
}
