// Motor de fórmulas das planilhas (sem eval: lê a fórmula com um analisador próprio).
// Aceita o jeito brasileiro e o do Excel em inglês:
//   =SOMA(A1:A10)   =SUM(A1:A10)   =MÉDIA(B2:B5;C2)   =SE(A1>10;"alto";"baixo")   =A1*1,5   =ARRED(C3;2)
// Separador de argumentos guardado é ";" (como no Excel em português). Vírgula entre dígitos é decimal.

// ---------------------------------------------------------------------------------------------------------------
// NÚMEROS E COLUNAS
// ---------------------------------------------------------------------------------------------------------------

/** "A" → 0, "Z" → 25, "AA" → 26 */
export function letrasParaColuna(letras) {
  let n = 0;
  for (const ch of String(letras).toUpperCase()) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

/** 0 → "A", 26 → "AA" */
export function colunaParaLetras(indice) {
  let n = indice + 1;
  let letras = "";
  while (n > 0) {
    const resto = (n - 1) % 26;
    letras = String.fromCharCode(65 + resto) + letras;
    n = Math.floor((n - 1) / 26);
  }
  return letras;
}

export function nomeCelula(linha, coluna) {
  return `${colunaParaLetras(coluna)}${linha + 1}`;
}

/**
 * Converte o que a pessoa digitou em número, no jeito brasileiro ou no americano.
 * "1.234,56" → 1234.56 · "1234,5" → 1234.5 · "1234.5" → 1234.5 · "1.234" → 1234 · "10%" → 0.1 · "R$ 5,00" → 5
 * @returns {number} NaN se não for número
 */
export function paraNumero(valor) {
  if (typeof valor === "number") return valor;
  if (typeof valor === "boolean") return valor ? 1 : 0;
  let t = String(valor ?? "").trim();
  if (!t) return NaN;
  let fator = 1;
  if (t.endsWith("%")) {
    fator = 0.01;
    t = t.slice(0, -1).trim();
  }
  t = t.replace(/^R\$\s*/i, "").replace(/\s/g, "");
  if (!/^[-+]?[\d.,]+$/.test(t) || !/\d/.test(t)) return NaN;
  const ultimoPonto = t.lastIndexOf(".");
  const ultimaVirgula = t.lastIndexOf(",");
  if (ultimoPonto >= 0 && ultimaVirgula >= 0) {
    // os dois: o último é o decimal
    t = ultimaVirgula > ultimoPonto ? t.replace(/\./g, "").replace(",", ".") : t.replace(/,/g, "");
  } else if (ultimaVirgula >= 0) {
    if ((t.match(/,/g) || []).length > 1) return NaN;
    t = t.replace(",", ".");
  } else if (ultimoPonto >= 0 && /^[-+]?\d{1,3}(\.\d{3})+$/.test(t)) {
    t = t.replace(/\./g, ""); // 1.234 ou 1.234.567 = milhar
  }
  const n = Number(t);
  return Number.isFinite(n) ? n * fator : NaN;
}

/** Número para mostrar na célula: até 10 casas, vírgula decimal. */
export function formatarNumero(n) {
  if (!Number.isFinite(n)) return "#NÚM!";
  const arredondado = Math.round(n * 1e10) / 1e10;
  return arredondado.toLocaleString("pt-BR", { maximumFractionDigits: 10, useGrouping: false });
}

export function ehFormula(texto) {
  return typeof texto === "string" && texto.length > 1 && texto[0] === "=";
}

// ---------------------------------------------------------------------------------------------------------------
// ERROS
// ---------------------------------------------------------------------------------------------------------------

class ErroPlanilha {
  constructor(codigo) {
    this.codigo = codigo;
  }
  toString() {
    return this.codigo;
  }
}
const ERRO = {
  valor: new ErroPlanilha("#VALOR!"),
  div0: new ErroPlanilha("#DIV/0!"),
  ref: new ErroPlanilha("#REF!"),
  nome: new ErroPlanilha("#NOME?"),
  ciclo: new ErroPlanilha("#CICLO!"),
  sintaxe: new ErroPlanilha("#ERRO!"),
  na: new ErroPlanilha("#N/D")
};
export function ehErro(v) {
  return v instanceof ErroPlanilha;
}

// ---------------------------------------------------------------------------------------------------------------
// LEITURA DA FÓRMULA (tokens → árvore)
// ---------------------------------------------------------------------------------------------------------------

const RE_REF = /^\$?([A-Za-z]{1,3})\$?(\d{1,7})/;

function tokenizar(fonte) {
  const tokens = [];
  let i = 0;
  while (i < fonte.length) {
    const ch = fonte[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if (ch === '"') {
      let j = i + 1;
      let texto = "";
      while (j < fonte.length) {
        if (fonte[j] === '"' && fonte[j + 1] === '"') {
          texto += '"';
          j += 2;
        } else if (fonte[j] === '"') {
          break;
        } else {
          texto += fonte[j++];
        }
      }
      if (j >= fonte.length) throw ERRO.sintaxe;
      tokens.push({ t: "texto", v: texto });
      i = j + 1;
      continue;
    }
    const resto = fonte.slice(i);
    // número: 12 · 1,5 · 1.5 · ,5 · 1e3. Depois de um valor (A1, 3, ")"), a vírgula é separador: ARRED(A1,2)
    const anterior = tokens[tokens.length - 1];
    const depoisDeValor = Boolean(anterior) && ["num", "texto", "ref", "colunas", "bool", ")"].includes(anterior.t);
    if (/\d/.test(ch) || ((ch === "," || ch === ".") && !depoisDeValor && /\d/.test(fonte[i + 1] || ""))) {
      const num = /^(\d+(?:[.,]\d+)?|[.,]\d+)(?:[eE][-+]?\d+)?/.exec(resto);
      if (num) {
        tokens.push({ t: "num", v: Number(num[0].replace(",", ".")) });
        i += num[0].length;
        continue;
      }
    }
    // coluna inteira: A:A, B:D
    const colunas = /^\$?([A-Za-z]{1,3}):\$?([A-Za-z]{1,3})(?![A-Za-z0-9_(])/.exec(resto);
    if (colunas) {
      const c1 = letrasParaColuna(colunas[1]);
      const c2 = letrasParaColuna(colunas[2]);
      tokens.push({ t: "colunas", c1: Math.min(c1, c2), c2: Math.max(c1, c2) });
      i += colunas[0].length;
      continue;
    }
    // função: letras (com acento e ponto, como CONT.NÚM) seguidas de "("
    const fn = /^([A-Za-zÀ-ÿ_][A-Za-zÀ-ÿ0-9_.]*)\s*\(/.exec(resto);
    if (fn) {
      tokens.push({ t: "fn", v: fn[1].toUpperCase() });
      i += fn[0].length;
      continue;
    }
    const ref = RE_REF.exec(resto);
    if (ref && !/[A-Za-z0-9_(]/.test(resto[ref[0].length] || "")) {
      tokens.push({ t: "ref", linha: Number(ref[2]) - 1, coluna: letrasParaColuna(ref[1]) });
      i += ref[0].length;
      continue;
    }
    const palavra = /^[A-Za-zÀ-ÿ_]+/.exec(resto);
    if (palavra) {
      const p = palavra[0].toUpperCase();
      if (p === "VERDADEIRO" || p === "TRUE") tokens.push({ t: "bool", v: true });
      else if (p === "FALSO" || p === "FALSE") tokens.push({ t: "bool", v: false });
      else throw ERRO.nome;
      i += palavra[0].length;
      continue;
    }
    const dois = fonte.slice(i, i + 2);
    if (dois === "<=" || dois === ">=" || dois === "<>") {
      tokens.push({ t: "op", v: dois });
      i += 2;
      continue;
    }
    if ("+-*/^&=<>%".includes(ch)) {
      tokens.push({ t: "op", v: ch });
      i++;
      continue;
    }
    if (ch === "(" || ch === ")" || ch === ":") {
      tokens.push({ t: ch });
      i++;
      continue;
    }
    if (ch === ";" || ch === ",") {
      tokens.push({ t: "sep" });
      i++;
      continue;
    }
    throw ERRO.sintaxe;
  }
  return tokens;
}

// Precedência (menor → maior): comparação, &, + -, * /, ^, unário, %
function analisar(tokens) {
  let p = 0;
  const olhar = () => tokens[p];
  const pegar = () => tokens[p++];
  const esperar = (tipo) => {
    const tk = pegar();
    if (!tk || tk.t !== tipo) throw ERRO.sintaxe;
    return tk;
  };

  function comparacao() {
    let esq = concatenacao();
    while (olhar() && olhar().t === "op" && ["=", "<>", "<", ">", "<=", ">="].includes(olhar().v)) {
      const op = pegar().v;
      esq = { n: "bin", op, esq, dir: concatenacao() };
    }
    return esq;
  }
  function concatenacao() {
    let esq = soma();
    while (olhar() && olhar().t === "op" && olhar().v === "&") {
      pegar();
      esq = { n: "bin", op: "&", esq, dir: soma() };
    }
    return esq;
  }
  function soma() {
    let esq = produto();
    while (olhar() && olhar().t === "op" && (olhar().v === "+" || olhar().v === "-")) {
      const op = pegar().v;
      esq = { n: "bin", op, esq, dir: produto() };
    }
    return esq;
  }
  function produto() {
    let esq = potencia();
    while (olhar() && olhar().t === "op" && (olhar().v === "*" || olhar().v === "/")) {
      const op = pegar().v;
      esq = { n: "bin", op, esq, dir: potencia() };
    }
    return esq;
  }
  function potencia() {
    let base = unario();
    while (olhar() && olhar().t === "op" && olhar().v === "^") {
      pegar();
      base = { n: "bin", op: "^", esq: base, dir: unario() };
    }
    return base;
  }
  function unario() {
    if (olhar() && olhar().t === "op" && (olhar().v === "-" || olhar().v === "+")) {
      const op = pegar().v;
      const valor = unario();
      return op === "-" ? { n: "neg", valor } : valor;
    }
    return porcentagem();
  }
  function porcentagem() {
    let valor = primario();
    while (olhar() && olhar().t === "op" && olhar().v === "%") {
      pegar();
      valor = { n: "pct", valor };
    }
    return valor;
  }
  function primario() {
    const tk = pegar();
    if (!tk) throw ERRO.sintaxe;
    if (tk.t === "num") return { n: "num", v: tk.v };
    if (tk.t === "texto") return { n: "texto", v: tk.v };
    if (tk.t === "bool") return { n: "bool", v: tk.v };
    if (tk.t === "colunas") return { n: "faixa", l1: 0, c1: tk.c1, l2: Infinity, c2: tk.c2 };
    if (tk.t === "ref") {
      if (olhar() && olhar().t === ":") {
        pegar();
        const fim = esperar("ref");
        return {
          n: "faixa",
          l1: Math.min(tk.linha, fim.linha), c1: Math.min(tk.coluna, fim.coluna),
          l2: Math.max(tk.linha, fim.linha), c2: Math.max(tk.coluna, fim.coluna)
        };
      }
      return { n: "ref", linha: tk.linha, coluna: tk.coluna };
    }
    if (tk.t === "(") {
      const dentro = comparacao();
      esperar(")");
      return dentro;
    }
    if (tk.t === "fn") {
      const args = [];
      if (olhar() && olhar().t === ")") {
        pegar();
      } else {
        for (;;) {
          // argumento vazio: SE(A1;;"x")
          if (olhar() && (olhar().t === "sep" || olhar().t === ")")) args.push({ n: "vazio" });
          else args.push(comparacao());
          const prox = pegar();
          if (!prox) throw ERRO.sintaxe;
          if (prox.t === ")") break;
          if (prox.t !== "sep") throw ERRO.sintaxe;
        }
      }
      return { n: "fn", nome: tk.v, args };
    }
    throw ERRO.sintaxe;
  }

  const arvore = comparacao();
  if (p !== tokens.length) throw ERRO.sintaxe;
  return arvore;
}

// ---------------------------------------------------------------------------------------------------------------
// FUNÇÕES
// ---------------------------------------------------------------------------------------------------------------

// Nome em português → nome interno (inglês, igual ao Excel). Usado também na exportação para .xlsx.
export const NOMES_FUNCOES = {
  SOMA: "SUM", MÉDIA: "AVERAGE", MEDIA: "AVERAGE", MÍNIMO: "MIN", MINIMO: "MIN", MÁXIMO: "MAX", MAXIMO: "MAX",
  "CONT.NÚM": "COUNT", "CONT.NUM": "COUNT", "CONT.VALORES": "COUNTA", "CONTAR.VAZIO": "COUNTBLANK",
  ARRED: "ROUND", "ARREDONDAR.PARA.CIMA": "ROUNDUP", "ARREDONDAR.PARA.BAIXO": "ROUNDDOWN", SE: "IF", E: "AND",
  OU: "OR", "NÃO": "NOT", NAO: "NOT", RAIZ: "SQRT", POTÊNCIA: "POWER", POTENCIA: "POWER", ABS: "ABS", MOD: "MOD",
  INT: "INT", HOJE: "TODAY", AGORA: "NOW", CONCATENAR: "CONCATENATE", MAIÚSCULA: "UPPER", MAIUSCULA: "UPPER",
  MINÚSCULA: "LOWER", MINUSCULA: "LOWER", NÚM: "LEN", NUM: "LEN", "NÚM.CARACT": "LEN", "NUM.CARACT": "LEN",
  "SOMASE": "SUMIF", "CONT.SE": "COUNTIF", "MÉDIASE": "AVERAGEIF", "MEDIASE": "AVERAGEIF", ESQUERDA: "LEFT",
  DIREITA: "RIGHT", "ARRUMAR": "TRIM", "SEERRO": "IFERROR", MED: "MEDIAN", PI: "PI"
};

/** Funções para o botão "fx" do editor (nome em português, como a pessoa digita). */
export const AJUDA_FUNCOES = [
  { nome: "SOMA", exemplo: "=SOMA(A1:A10)", descricao: "Soma os números" },
  { nome: "MÉDIA", exemplo: "=MÉDIA(B2:B20)", descricao: "Média dos números" },
  { nome: "MÍNIMO", exemplo: "=MÍNIMO(C2:C9)", descricao: "Menor valor" },
  { nome: "MÁXIMO", exemplo: "=MÁXIMO(C2:C9)", descricao: "Maior valor" },
  { nome: "CONT.NÚM", exemplo: "=CONT.NÚM(A:A)", descricao: "Quantas células têm número" },
  { nome: "CONT.VALORES", exemplo: "=CONT.VALORES(A2:A50)", descricao: "Quantas células não estão vazias" },
  { nome: "SE", exemplo: '=SE(D2>=7;"Aprovado";"Reprovado")', descricao: "Escolhe um valor pela condição" },
  { nome: "SOMASE", exemplo: '=SOMASE(A2:A20;"Pago";C2:C20)', descricao: "Soma só o que atende à condição" },
  { nome: "CONT.SE", exemplo: '=CONT.SE(B2:B30;">100")', descricao: "Conta o que atende à condição" },
  { nome: "ARRED", exemplo: "=ARRED(A1;2)", descricao: "Arredonda com N casas" },
  { nome: "HOJE", exemplo: "=HOJE()", descricao: "Data de hoje" },
  { nome: "CONCATENAR", exemplo: '=CONCATENAR(A1;" ";B1)', descricao: "Junta textos (ou use &)" },
  { nome: "SEERRO", exemplo: '=SEERRO(A1/B1;0)', descricao: "Valor alternativo se der erro" },
  { nome: "RAIZ", exemplo: "=RAIZ(A1)", descricao: "Raiz quadrada" }
];

function nomeInterno(nome) {
  return NOMES_FUNCOES[nome] || nome;
}

function paraTexto(v) {
  if (ehErro(v)) throw v;
  if (v === null || v === undefined) return "";
  if (typeof v === "boolean") return v ? "VERDADEIRO" : "FALSO";
  if (typeof v === "number") return formatarNumero(v);
  return String(v);
}

function numeroOuErro(v) {
  if (ehErro(v)) throw v;
  if (v === null || v === undefined || v === "") return 0;
  if (typeof v === "boolean") return v ? 1 : 0;
  const n = paraNumero(v);
  if (Number.isNaN(n)) throw ERRO.valor;
  return n;
}

function verdade(v) {
  if (ehErro(v)) throw v;
  if (typeof v === "boolean") return v;
  if (typeof v === "number") return v !== 0;
  if (v === "" || v === null || v === undefined) return false;
  const t = String(v).toUpperCase();
  if (t === "VERDADEIRO" || t === "TRUE") return true;
  if (t === "FALSO" || t === "FALSE") return false;
  const n = paraNumero(v);
  if (Number.isNaN(n)) throw ERRO.valor;
  return n !== 0;
}

/** Junta valores de argumentos (faixas viram listas). */
function achatar(lista) {
  const saida = [];
  for (const v of lista) {
    if (Array.isArray(v)) saida.push(...v);
    else saida.push(v);
  }
  return saida;
}

/** Números de uma lista (ignora textos e vazios, como o Excel faz dentro de faixas). */
function numerosDe(valores, deFaixa) {
  const nums = [];
  for (const v of valores) {
    if (ehErro(v)) throw v;
    if (typeof v === "number") nums.push(v);
    else if (typeof v === "boolean") {
      if (!deFaixa) nums.push(v ? 1 : 0);
    } else if (v !== "" && v !== null && v !== undefined) {
      const n = paraNumero(v);
      if (!Number.isNaN(n)) nums.push(n);
      else if (!deFaixa) throw ERRO.valor;
    }
  }
  return nums;
}

/** Critério do SOMASE/CONT.SE: ">100", "<>0", "=Pago", "Pago", 5 */
function criarCriterio(criterio) {
  const t = typeof criterio === "number" ? String(criterio) : String(criterio ?? "");
  const m = /^(<=|>=|<>|<|>|=)?(.*)$/.exec(t);
  const op = m[1] || "=";
  const alvoTexto = m[2];
  const alvoNum = paraNumero(alvoTexto);
  return (v) => {
    const vNum = typeof v === "number" ? v : paraNumero(v);
    if (!Number.isNaN(alvoNum) && !Number.isNaN(vNum)) {
      if (op === "=") return vNum === alvoNum;
      if (op === "<>") return vNum !== alvoNum;
      if (op === "<") return vNum < alvoNum;
      if (op === ">") return vNum > alvoNum;
      if (op === "<=") return vNum <= alvoNum;
      return vNum >= alvoNum;
    }
    const a = String(v ?? "").toLowerCase();
    const b = alvoTexto.toLowerCase();
    if (op === "=") return a === b;
    if (op === "<>") return a !== b;
    return false;
  };
}

function hojeSerial(comHora) {
  // Data como número de série do Excel (dias desde 30/12/1899), mostrada como data pela formatação
  const agora = new Date();
  const base = Date.UTC(1899, 11, 30);
  const local = Date.UTC(agora.getFullYear(), agora.getMonth(), agora.getDate(),
    comHora ? agora.getHours() : 0, comHora ? agora.getMinutes() : 0);
  return new DataSerial((local - base) / 86400000, comHora);
}

/** Número que representa uma data (aparece como dd/mm/aaaa). */
export class DataSerial {
  constructor(dias, comHora = false) {
    this.dias = dias;
    this.comHora = comHora;
  }
  valueOf() {
    return this.dias;
  }
  toString() {
    const ms = Date.UTC(1899, 11, 30) + this.dias * 86400000;
    const d = new Date(ms);
    const data = d.toLocaleDateString("pt-BR", { timeZone: "UTC" });
    return this.comHora ? `${data} ${d.toLocaleTimeString("pt-BR", { timeZone: "UTC", hour: "2-digit", minute: "2-digit" })}` : data;
  }
}

const FUNCOES = {
  SUM: (a) => numerosDe(achatar(a.valores), true).reduce((s, n) => s + n, 0),
  AVERAGE: (a) => {
    const nums = numerosDe(achatar(a.valores), true);
    if (!nums.length) throw ERRO.div0;
    return nums.reduce((s, n) => s + n, 0) / nums.length;
  },
  MIN: (a) => {
    const nums = numerosDe(achatar(a.valores), true);
    return nums.length ? Math.min(...nums) : 0;
  },
  MAX: (a) => {
    const nums = numerosDe(achatar(a.valores), true);
    return nums.length ? Math.max(...nums) : 0;
  },
  MEDIAN: (a) => {
    const nums = numerosDe(achatar(a.valores), true).sort((x, y) => x - y);
    if (!nums.length) throw ERRO.na;
    const meio = Math.floor(nums.length / 2);
    return nums.length % 2 ? nums[meio] : (nums[meio - 1] + nums[meio]) / 2;
  },
  COUNT: (a) => achatar(a.valores).filter((v) => typeof v === "number" || (typeof v === "string" && v !== "" &&
    !Number.isNaN(paraNumero(v)))).length,
  COUNTA: (a) => achatar(a.valores).filter((v) => v !== "" && v !== null && v !== undefined).length,
  COUNTBLANK: (a) => achatar(a.valores).filter((v) => v === "" || v === null || v === undefined).length,
  ROUND: (a) => {
    const n = numeroOuErro(a.valores[0]);
    const casas = a.valores.length > 1 ? numeroOuErro(a.valores[1]) : 0;
    const f = 10 ** casas;
    return Math.round((n + Math.sign(n) * Number.EPSILON) * f) / f;
  },
  ROUNDUP: (a) => {
    const n = numeroOuErro(a.valores[0]);
    const f = 10 ** (a.valores.length > 1 ? numeroOuErro(a.valores[1]) : 0);
    return (n < 0 ? -Math.ceil(-n * f) : Math.ceil(n * f)) / f;
  },
  ROUNDDOWN: (a) => {
    const n = numeroOuErro(a.valores[0]);
    const f = 10 ** (a.valores.length > 1 ? numeroOuErro(a.valores[1]) : 0);
    return Math.trunc(n * f) / f;
  },
  ABS: (a) => Math.abs(numeroOuErro(a.valores[0])),
  INT: (a) => Math.floor(numeroOuErro(a.valores[0])),
  SQRT: (a) => {
    const n = numeroOuErro(a.valores[0]);
    if (n < 0) throw ERRO.valor;
    return Math.sqrt(n);
  },
  POWER: (a) => numeroOuErro(a.valores[0]) ** numeroOuErro(a.valores[1]),
  MOD: (a) => {
    const d = numeroOuErro(a.valores[1]);
    if (d === 0) throw ERRO.div0;
    const n = numeroOuErro(a.valores[0]);
    return n - d * Math.floor(n / d);
  },
  PI: () => Math.PI,
  AND: (a) => achatar(a.valores).every(verdade),
  OR: (a) => achatar(a.valores).some(verdade),
  NOT: (a) => !verdade(a.valores[0]),
  TODAY: () => hojeSerial(false),
  NOW: () => hojeSerial(true),
  CONCATENATE: (a) => achatar(a.valores).map(paraTexto).join(""),
  UPPER: (a) => paraTexto(a.valores[0]).toUpperCase(),
  LOWER: (a) => paraTexto(a.valores[0]).toLowerCase(),
  LEN: (a) => paraTexto(a.valores[0]).length,
  TRIM: (a) => paraTexto(a.valores[0]).trim().replace(/\s+/g, " "),
  LEFT: (a) => paraTexto(a.valores[0]).slice(0, a.valores.length > 1 ? numeroOuErro(a.valores[1]) : 1),
  RIGHT: (a) => {
    const t = paraTexto(a.valores[0]);
    const n = a.valores.length > 1 ? numeroOuErro(a.valores[1]) : 1;
    return n ? t.slice(-n) : "";
  },
  SUMIF: (a) => {
    const faixa = a.valores[0];
    const teste = criarCriterio(a.valores[1]);
    const somar = a.valores.length > 2 ? a.valores[2] : faixa;
    if (!Array.isArray(faixa) || !Array.isArray(somar)) throw ERRO.valor;
    let total = 0;
    faixa.forEach((v, i) => {
      if (teste(v)) {
        const n = typeof somar[i] === "number" ? somar[i] : paraNumero(somar[i]);
        if (!Number.isNaN(n)) total += n;
      }
    });
    return total;
  },
  COUNTIF: (a) => {
    const faixa = a.valores[0];
    if (!Array.isArray(faixa)) throw ERRO.valor;
    const teste = criarCriterio(a.valores[1]);
    return faixa.filter((v) => v !== "" && teste(v)).length;
  },
  AVERAGEIF: (a) => {
    const faixa = a.valores[0];
    const teste = criarCriterio(a.valores[1]);
    const media = a.valores.length > 2 ? a.valores[2] : faixa;
    if (!Array.isArray(faixa) || !Array.isArray(media)) throw ERRO.valor;
    const nums = [];
    faixa.forEach((v, i) => {
      if (teste(v)) {
        const n = typeof media[i] === "number" ? media[i] : paraNumero(media[i]);
        if (!Number.isNaN(n)) nums.push(n);
      }
    });
    if (!nums.length) throw ERRO.div0;
    return nums.reduce((s, n) => s + n, 0) / nums.length;
  }
};

// SE e SEERRO avaliam só o ramo escolhido (o outro pode ter erro e não importa)
const FUNCOES_PREGUICOSAS = {
  IF: (args, avaliar) => {
    if (args.length < 2) throw ERRO.valor;
    const condicao = verdade(avaliar(args[0]));
    if (condicao) return avaliar(args[1]);
    return args.length > 2 ? avaliar(args[2]) : false;
  },
  IFERROR: (args, avaliar) => {
    try {
      const v = avaliar(args[0]);
      if (ehErro(v)) return avaliar(args[1]);
      return v;
    } catch (erro) {
      if (ehErro(erro)) return avaliar(args[1]);
      throw erro;
    }
  }
};

// ---------------------------------------------------------------------------------------------------------------
// AVALIADOR DA PLANILHA
// ---------------------------------------------------------------------------------------------------------------

const cacheArvores = new Map();
function arvoreDe(formula) {
  let arvore = cacheArvores.get(formula);
  if (!arvore) {
    try {
      arvore = analisar(tokenizar(formula.slice(1)));
    } catch (erro) {
      arvore = { n: "erro", erro: ehErro(erro) ? erro : ERRO.sintaxe };
    }
    if (cacheArvores.size > 5000) cacheArvores.clear();
    cacheArvores.set(formula, arvore);
  }
  return arvore;
}

const LIMITE_FAIXA = 200000; // células numa faixa (A:A numa planilha enorme)

/**
 * Cria o calculador de uma aba. Guarda os resultados até a planilha mudar (chame de novo depois de editar).
 * @param {string[][]} linhas  valores crus (o que a pessoa digitou, fórmulas começam com "=")
 * @returns {{ valor: (l: number, c: number) => any, texto: (l: number, c: number) => string, ehNumero: (l: number, c: number) => boolean }}
 */
export function criarCalculador(linhas) {
  const cache = new Map();
  const calculando = new Set();
  const totalLinhas = () => linhas.length;

  function cru(l, c) {
    const linha = linhas[l];
    return linha ? linha[c] ?? "" : "";
  }

  function valor(l, c) {
    const chave = l * 100000 + c;
    if (cache.has(chave)) return cache.get(chave);
    const bruto = cru(l, c);
    let resultado;
    if (ehFormula(bruto)) {
      if (calculando.has(chave)) return ERRO.ciclo;
      calculando.add(chave);
      try {
        resultado = avaliarNo(arvoreDe(bruto));
        if (Array.isArray(resultado)) resultado = resultado.length ? resultado[0] : "";
      } catch (erro) {
        resultado = ehErro(erro) ? erro : ERRO.sintaxe;
        if (!ehErro(erro)) console.warn("Fórmula:", bruto, erro);
      } finally {
        calculando.delete(chave);
      }
    } else if (bruto === "" || bruto === null || bruto === undefined) {
      resultado = "";
    } else {
      const n = paraNumero(bruto);
      resultado = Number.isNaN(n) ? String(bruto) : n;
    }
    cache.set(chave, resultado);
    return resultado;
  }

  function faixa(no) {
    const l2 = Math.min(no.l2, totalLinhas() - 1);
    const valores = [];
    if ((l2 - no.l1 + 1) * (no.c2 - no.c1 + 1) > LIMITE_FAIXA) throw ERRO.valor;
    for (let l = no.l1; l <= l2; l++) {
      for (let c = no.c1; c <= no.c2; c++) valores.push(valor(l, c));
    }
    return valores;
  }

  function avaliarNo(no) {
    switch (no.n) {
      case "erro":
        throw no.erro;
      case "num":
      case "texto":
      case "bool":
        return no.v;
      case "vazio":
        return "";
      case "ref": {
        const v = valor(no.linha, no.coluna);
        if (ehErro(v)) throw v;
        return v;
      }
      case "faixa":
        return faixa(no);
      case "neg":
        return -numeroOuErro(unico(avaliarNo(no.valor)));
      case "pct":
        return numeroOuErro(unico(avaliarNo(no.valor))) / 100;
      case "bin":
        return binario(no.op, unico(avaliarNo(no.esq)), unico(avaliarNo(no.dir)));
      case "fn": {
        const nome = nomeInterno(no.nome);
        if (FUNCOES_PREGUICOSAS[nome]) {
          return FUNCOES_PREGUICOSAS[nome](no.args, (arg) => unicoOuLista(avaliarNo(arg)));
        }
        const fn = FUNCOES[nome];
        if (!fn) throw ERRO.nome;
        const valores = no.args.map((arg) => avaliarNo(arg));
        return fn({ valores });
      }
      default:
        throw ERRO.sintaxe;
    }
  }

  function unico(v) {
    if (Array.isArray(v)) {
      if (v.length !== 1) throw ERRO.valor;
      return v[0];
    }
    return v;
  }
  function unicoOuLista(v) {
    return Array.isArray(v) && v.length === 1 ? v[0] : v;
  }

  function binario(op, a, b) {
    if (ehErro(a)) throw a;
    if (ehErro(b)) throw b;
    if (op === "&") return paraTexto(a) + paraTexto(b);
    if (["=", "<>", "<", ">", "<=", ">="].includes(op)) {
      const na = typeof a === "number" || a instanceof DataSerial ? Number(a) : paraNumero(a);
      const nb = typeof b === "number" || b instanceof DataSerial ? Number(b) : paraNumero(b);
      let x;
      let y;
      if (!Number.isNaN(na) && !Number.isNaN(nb) && a !== "" && b !== "") {
        x = na;
        y = nb;
      } else {
        x = paraTexto(a).toLowerCase();
        y = paraTexto(b).toLowerCase();
      }
      if (op === "=") return x === y;
      if (op === "<>") return x !== y;
      if (op === "<") return x < y;
      if (op === ">") return x > y;
      if (op === "<=") return x <= y;
      return x >= y;
    }
    const x = numeroOuErro(a);
    const y = numeroOuErro(b);
    if (op === "+") return x + y;
    if (op === "-") return x - y;
    if (op === "*") return x * y;
    if (op === "/") {
      if (y === 0) throw ERRO.div0;
      return x / y;
    }
    if (op === "^") return x ** y;
    throw ERRO.sintaxe;
  }

  function texto(l, c) {
    const v = valor(l, c);
    if (ehErro(v)) return v.codigo;
    if (v instanceof DataSerial) return v.toString();
    if (typeof v === "number") {
      // número digitado aparece como foi digitado; resultado de fórmula aparece formatado
      return ehFormula(cru(l, c)) ? formatarNumero(v) : String(cru(l, c));
    }
    if (typeof v === "boolean") return v ? "VERDADEIRO" : "FALSO";
    return String(v);
  }

  function ehNumero(l, c) {
    const v = valor(l, c);
    return typeof v === "number" || v instanceof DataSerial;
  }

  return { valor, texto, ehNumero };
}

// ---------------------------------------------------------------------------------------------------------------
// AJUSTE DE REFERÊNCIAS (inserir/excluir linha ou coluna) E CONVERSÃO PARA O EXCEL
// ---------------------------------------------------------------------------------------------------------------

/** Aplica fn em cada pedaço da fórmula que NÃO está entre aspas. */
function foraDeAspas(formula, fn) {
  return formula.split(/("(?:[^"]|"")*")/).map((parte, i) => (i % 2 ? parte : fn(parte))).join("");
}

const RE_REF_GLOBAL = /(^|[^A-Za-z0-9_.À-ÿ])(\$?)([A-Za-z]{1,3})(\$?)(\d{1,7})(?![A-Za-z0-9_(])/g;

/**
 * Corrige as referências de uma fórmula quando linhas/colunas entram ou saem.
 * @param {string} formula  "=SOMA(A1:A10)"
 * @param {{ eixo: "linha"|"coluna", indice: number, quantidade: number }} mudanca
 *        quantidade > 0 = inseridas antes de "indice"; < 0 = excluídas a partir de "indice"
 */
export function ajustarReferencias(formula, { eixo, indice, quantidade }) {
  if (!ehFormula(formula)) return formula;
  return foraDeAspas(formula, (parte) => parte.replace(RE_REF_GLOBAL, (tudo, antes, s1, letras, s2, numero) => {
    let linha = Number(numero) - 1;
    let coluna = letrasParaColuna(letras);
    let alvo = eixo === "linha" ? linha : coluna;
    if (quantidade > 0) {
      if (alvo >= indice) alvo += quantidade;
    } else {
      const fim = indice - quantidade; // exclusivo
      if (alvo >= indice && alvo < fim) return `${antes}#REF!`;
      if (alvo >= fim) alvo += quantidade;
    }
    if (eixo === "linha") linha = alvo;
    else coluna = alvo;
    return `${antes}${s1}${colunaParaLetras(coluna)}${s2}${linha + 1}`;
  }));
}

/**
 * Desloca as referências relativas (sem $) quando a fórmula muda de lugar (ordenar, copiar):
 * "=B2*C2" levada 3 linhas para baixo vira "=B5*C5"; "=$B$2" não muda.
 */
export function deslocarReferencias(formula, dLinhas, dColunas = 0) {
  if (!ehFormula(formula) || (!dLinhas && !dColunas)) return formula;
  return foraDeAspas(formula, (parte) => parte.replace(RE_REF_GLOBAL, (tudo, antes, s1, letras, s2, numero) => {
    const coluna = s1 ? letrasParaColuna(letras) : letrasParaColuna(letras) + dColunas;
    const linha = s2 ? Number(numero) - 1 : Number(numero) - 1 + dLinhas;
    if (coluna < 0 || linha < 0) return `${antes}#REF!`;
    return `${antes}${s1}${colunaParaLetras(coluna)}${s2}${linha + 1}`;
  }));
}

/** Fórmula guardada (português, ";") → fórmula do Excel (inglês, ","), sem o "=". */
export function formulaParaExcel(formula) {
  const corpo = formula.replace(/^=/, "");
  return foraDeAspas(corpo, (parte) => parte
    .replace(/([A-Za-zÀ-ÿ_][A-Za-zÀ-ÿ0-9_.]*)\s*\(/g, (t, nome) => `${nomeInterno(nome.toUpperCase())}(`)
    .replace(/(\d),(\d)/g, "$1.$2")
    .replace(/;/g, ","));
}

/** Fórmula do Excel (cell.f, inglês, ",") → como guardamos ("=" + ";" entre argumentos). */
const NOMES_PT = (() => {
  const mapa = {};
  for (const [pt, en] of Object.entries(NOMES_FUNCOES)) if (!mapa[en]) mapa[en] = pt;
  mapa.LEN = "NÚM.CARACT";
  return mapa;
})();

export function formulaDoExcel(f) {
  return "=" + foraDeAspas(String(f), (parte) => parte
    .replace(/([A-Za-z_][A-Za-z0-9_.]*)\s*\(/g, (t, nome) => `${NOMES_PT[nome.toUpperCase()] || nome}(`)
    .replace(/,/g, ";")
    .replace(/(\d)\.(\d)/g, "$1,$2"));
}
