// Busca no texto da tela: monta a expressão e marca as ocorrências com <mark>.
// Usada pelo leitor de fluxo e pela camada de texto do PDF.

const VARIANTES = {
  a: "aáàâãäå", e: "eéèêë", i: "iíìîï", o: "oóòôõö", u: "uúùûü", c: "cç", n: "nñ", y: "yýÿ"
};

function escaparRegex(texto) {
  return texto.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * @param {string} termo
 * @param {{ maiusculas?: boolean, palavraInteira?: boolean, ignorarAcentos?: boolean }} opcoes
 * @returns {RegExp|null}
 */
export function montarRegex(termo, { maiusculas = false, palavraInteira = false, ignorarAcentos = true } = {}) {
  const limpo = String(termo || "").trim();
  if (!limpo) return null;
  let padrao = "";
  for (const letra of limpo.normalize("NFC")) {
    const base = letra.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
    if (ignorarAcentos && VARIANTES[base]) {
      const grupo = maiusculas && letra !== letra.toLowerCase()
        ? VARIANTES[base].toUpperCase()
        : maiusculas ? VARIANTES[base] : VARIANTES[base] + VARIANTES[base].toUpperCase();
      padrao += `[${grupo}]`;
    } else if (/\s/.test(letra)) {
      padrao += "\\s+";
    } else {
      padrao += escaparRegex(letra);
    }
  }
  if (palavraInteira) padrao = `(?<![\\p{L}\\p{N}_])${padrao}(?![\\p{L}\\p{N}_])`;
  return new RegExp(padrao, maiusculas ? "gu" : "giu");
}

/** Tira todas as marcas de busca de "raiz" e junta os textos de volta. */
export function limparMarcas(raiz) {
  const marcas = raiz.querySelectorAll("mark.busca-marca");
  const pais = new Set();
  marcas.forEach((m) => {
    pais.add(m.parentNode);
    m.replaceWith(document.createTextNode(m.textContent));
  });
  pais.forEach((p) => p && p.normalize());
}

/**
 * Marca as ocorrências dentro de "raiz".
 * @returns {HTMLElement[]} as marcas na ordem do documento
 */
export function marcarOcorrencias(raiz, regex, limite = 3000) {
  if (!regex) return [];
  const caminhante = document.createTreeWalker(raiz, NodeFilter.SHOW_TEXT, {
    acceptNode(no) {
      const pai = no.parentNode;
      if (!pai || ["SCRIPT", "STYLE", "MARK"].includes(pai.nodeName)) return NodeFilter.FILTER_REJECT;
      return no.nodeValue.trim() ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
    }
  });
  const nos = [];
  let no;
  while ((no = caminhante.nextNode())) nos.push(no);

  const marcas = [];
  for (const texto of nos) {
    if (marcas.length >= limite) break;
    const valor = texto.nodeValue;
    regex.lastIndex = 0;
    let achado = regex.exec(valor);
    if (!achado) continue;
    const fragmento = document.createDocumentFragment();
    let ultimo = 0;
    while (achado && marcas.length < limite) {
      if (achado[0].length === 0) {
        regex.lastIndex++;
        achado = regex.exec(valor);
        continue;
      }
      if (achado.index > ultimo) fragmento.appendChild(document.createTextNode(valor.slice(ultimo, achado.index)));
      const marca = document.createElement("mark");
      marca.className = "busca-marca";
      marca.textContent = achado[0];
      fragmento.appendChild(marca);
      marcas.push(marca);
      ultimo = achado.index + achado[0].length;
      achado = regex.exec(valor);
    }
    if (ultimo < valor.length) fragmento.appendChild(document.createTextNode(valor.slice(ultimo)));
    texto.parentNode.replaceChild(fragmento, texto);
  }
  return marcas;
}

/** Conta ocorrências num texto simples (usado para varrer páginas de PDF sem desenhar). */
export function contarNoTexto(texto, regex) {
  if (!regex) return 0;
  regex.lastIndex = 0;
  let n = 0;
  while (regex.exec(texto)) {
    n++;
    if (n > 10000) break;
  }
  return n;
}
