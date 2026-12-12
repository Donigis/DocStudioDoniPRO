// Âncoras de texto: transformam uma seleção em "deslocamentos de letras" dentro de um elemento
// (que sobrevivem a fechar e abrir o documento) e desenham os destaques de volta com <span class="destaque">.
// Usado pelo leitor de fluxo (dentro de cada bloco) e pelo PDF (dentro da camada de texto de cada página).

export const CORES_DESTAQUE = {
  amarelo: { nome: "Amarelo", fundo: "rgba(250, 204, 21, 0.42)", ponto: "#facc15" },
  verde: { nome: "Verde", fundo: "rgba(74, 222, 128, 0.4)", ponto: "#4ade80" },
  azul: { nome: "Azul", fundo: "rgba(96, 165, 250, 0.42)", ponto: "#60a5fa" },
  rosa: { nome: "Rosa", fundo: "rgba(244, 114, 182, 0.42)", ponto: "#f472b6" }
};

function nosDeTexto(raiz) {
  const doc = raiz.ownerDocument || document;
  const caminhante = doc.createTreeWalker(raiz, NodeFilter.SHOW_TEXT);
  const nos = [];
  let no;
  while ((no = caminhante.nextNode())) nos.push(no);
  return nos;
}

/** Quantas letras existem em "raiz" antes do ponto (no, desloc). */
export function deslocamentoDe(raiz, no, desloc) {
  const doc = raiz.ownerDocument || document;
  const faixa = doc.createRange();
  faixa.setStart(raiz, 0);
  try {
    faixa.setEnd(no, desloc);
  } catch {
    return 0;
  }
  return faixa.toString().length;
}

/** Ponto (nó de texto + deslocamento) que fica "n" letras depois do começo de "raiz". */
export function pontoEm(raiz, n) {
  const nos = nosDeTexto(raiz);
  let resto = Math.max(0, n);
  for (const no of nos) {
    const tamanho = no.nodeValue.length;
    if (resto <= tamanho) return { no, desloc: resto };
    resto -= tamanho;
  }
  const ultimo = nos[nos.length - 1];
  return ultimo ? { no: ultimo, desloc: ultimo.nodeValue.length } : null;
}

/** Range que vai de "inicio" letras em raizInicio até "fim" letras em raizFim. */
export function faixaDeDeslocamentos(raizInicio, inicio, raizFim, fim) {
  const a = pontoEm(raizInicio, inicio);
  const b = pontoEm(raizFim, fim);
  if (!a || !b) return null;
  const faixa = (raizInicio.ownerDocument || document).createRange();
  faixa.setStart(a.no, a.desloc);
  faixa.setEnd(b.no, b.desloc);
  return faixa.collapsed ? null : faixa;
}

/**
 * Envolve cada pedaço de texto da faixa num <span class="destaque">.
 * @returns {HTMLElement[]} os spans criados
 */
export function envolverFaixa(faixa, { id, cor, classe = "destaque", temNota = false }) {
  const doc = faixa.startContainer.ownerDocument || document;
  const raiz = faixa.commonAncestorContainer.nodeType === 1
    ? faixa.commonAncestorContainer
    : faixa.commonAncestorContainer.parentNode;
  const nos = nosDeTexto(raiz).filter((no) => faixa.intersectsNode(no) && no.nodeValue.length);
  // Guardados antes de mexer no DOM (dividir os nós muda a faixa)
  const { startContainer, startOffset, endContainer, endOffset } = faixa;
  const criados = [];
  for (const no of nos) {
    let alvo = no;
    let fim = no.nodeValue.length;
    if (no === endContainer) fim = endOffset;
    if (no === startContainer && startOffset > 0) {
      alvo = no.splitText(startOffset);
      fim -= startOffset;
    }
    if (fim <= 0) continue;
    if (fim < alvo.nodeValue.length) alvo.splitText(fim);
    // Espaços soltos entre blocos (ex.: entre linhas de tabela) não recebem span: quebraria a estrutura
    if (!alvo.nodeValue.trim()) continue;
    const span = doc.createElement("span");
    span.className = `${classe} destaque-${cor}${temNota ? " com-nota" : ""}`;
    span.dataset.anotacao = String(id);
    alvo.parentNode.insertBefore(span, alvo);
    span.appendChild(alvo);
    criados.push(span);
  }
  return criados;
}

/** Tira os spans de destaque de "raiz" e junta os textos de volta. */
export function removerDestaques(raiz, seletor = "span.destaque") {
  const pais = new Set();
  raiz.querySelectorAll(seletor).forEach((span) => {
    const pai = span.parentNode;
    if (!pai) return;
    while (span.firstChild) pai.insertBefore(span.firstChild, span);
    span.remove();
    pais.add(pai);
  });
  pais.forEach((p) => p.normalize());
}

/**
 * Texto de uma faixa com espaço entre blocos e linhas (o Range.toString() junta "fim.Começo" e,
 * no PDF, as linhas separadas por <br>).
 */
export function textoDaFaixa(faixa) {
  const fragmento = faixa.cloneContents();
  fragmento.querySelectorAll("br").forEach((br) => br.replaceWith(" "));
  fragmento.querySelectorAll("p, div, li, h1, h2, h3, h4, h5, h6, tr, td, th, blockquote, pre, dd, dt")
    .forEach((el) => el.append(" "));
  return fragmento.textContent.replace(/\s+/g, " ").trim();
}

/** Texto curto para mostrar no painel (sem quebras e espaços repetidos). */
export function textoLimpo(texto, maximo = 2000) {
  const limpo = String(texto || "").replace(/\s+/g, " ").trim();
  return limpo.length > maximo ? `${limpo.slice(0, maximo - 1)}…` : limpo;
}

/** Divide um texto longo em pedaços de até "maximo" letras, cortando em fim de frase quando der. */
export function dividirParaVoz(texto, maximo = 1200) {
  const limpo = String(texto || "").replace(/\s+/g, " ").trim();
  if (limpo.length <= maximo) return limpo ? [limpo] : [];
  const partes = [];
  let resto = limpo;
  while (resto.length > maximo) {
    const janela = resto.slice(0, maximo);
    let corte = Math.max(janela.lastIndexOf(". "), janela.lastIndexOf("! "), janela.lastIndexOf("? "),
      janela.lastIndexOf("; "));
    if (corte < maximo * 0.4) corte = janela.lastIndexOf(" ");
    if (corte < 1) corte = maximo - 1;
    partes.push(resto.slice(0, corte + 1).trim());
    resto = resto.slice(corte + 1).trim();
  }
  if (resto) partes.push(resto);
  return partes;
}
