// Funções pequenas usadas no app inteiro.

export function escapeHtml(valor) {
  return String(valor == null ? "" : valor)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function gerarId(prefixo = "doc") {
  const aleatorio = Math.random().toString(36).slice(2, 8);
  return `${prefixo}_${Date.now().toString(36)}_${aleatorio}`;
}

export function extensaoDe(nome) {
  const limpo = String(nome || "").split(/[?#]/)[0];
  const ponto = limpo.lastIndexOf(".");
  if (ponto <= 0 || ponto === limpo.length - 1) return "";
  return limpo.slice(ponto + 1).toLowerCase();
}

export function nomeSemExtensao(nome) {
  const ext = extensaoDe(nome);
  return ext ? String(nome).slice(0, -(ext.length + 1)) : String(nome || "");
}

export function formatarTamanho(bytes) {
  const n = Number(bytes) || 0;
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1).replace(".", ",")} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / 1024 / 1024).toFixed(1).replace(".", ",")} MB`;
  return `${(n / 1024 / 1024 / 1024).toFixed(2).replace(".", ",")} GB`;
}

// "agora", "há 5 min", "hoje 14:30", "ontem 09:12", "03/12 18:00", "03/12/2025"
export function formatarDataRelativa(ms) {
  if (!ms) return "";
  const data = new Date(ms);
  const agora = new Date();
  const diffMin = Math.floor((agora - data) / 60000);
  if (diffMin < 1) return "agora";
  if (diffMin < 60) return `há ${diffMin} min`;
  const hora = data.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  const inicioHoje = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate()).getTime();
  if (ms >= inicioHoje) return `hoje ${hora}`;
  if (ms >= inicioHoje - 86400000) return `ontem ${hora}`;
  if (data.getFullYear() === agora.getFullYear()) {
    return `${data.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })} ${hora}`;
  }
  return data.toLocaleDateString("pt-BR");
}

export function debounce(fn, atraso = 300) {
  let timer = null;
  const chamar = (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), atraso);
  };
  chamar.cancelar = () => clearTimeout(timer);
  return chamar;
}

// Busca sem acento e sem diferenciar maiúsculas: "Relatório" acha "relatorio".
export function normalizarBusca(texto) {
  return String(texto || "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim();
}

/**
 * Espera a promessa até "ms". Se passar do tempo, rejeita com um erro que tem `prazoEsgotado: true`
 * (nada no app fica "carregando" para sempre sem explicar o motivo).
 */
export function comPrazo(promessa, ms, mensagem = "Demorou demais para responder") {
  let timer;
  const limite = new Promise((_, rejeitar) => {
    timer = setTimeout(() => {
      const erro = new Error(mensagem);
      erro.prazoEsgotado = true;
      rejeitar(erro);
    }, ms);
  });
  return Promise.race([promessa, limite]).finally(() => clearTimeout(timer));
}

export function base64ParaBlob(base64, tipo = "application/octet-stream") {
  const binario = atob(base64);
  const tamanho = binario.length;
  const bytes = new Uint8Array(tamanho);
  for (let i = 0; i < tamanho; i++) bytes[i] = binario.charCodeAt(i);
  return new Blob([bytes], { type: tipo });
}

export function blobParaBase64(blob) {
  return new Promise((resolver, rejeitar) => {
    const leitor = new FileReader();
    leitor.onload = () => {
      const resultado = String(leitor.result || "");
      resolver(resultado.slice(resultado.indexOf(",") + 1));
    };
    leitor.onerror = () => rejeitar(leitor.error);
    leitor.readAsDataURL(blob);
  });
}

// Nome seguro para gravar no Android (sem / \ : * ? " < > |)
export function nomeDeArquivoSeguro(nome) {
  const limpo = String(nome || "arquivo").replace(/[\\/:*?"<>|\u0000-\u001f]/g, "_").trim();
  return limpo.slice(0, 150) || "arquivo";
}

export function criarElemento(html) {
  const modelo = document.createElement("template");
  modelo.innerHTML = html.trim();
  return modelo.content.firstElementChild;
}
