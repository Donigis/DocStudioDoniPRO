// Estado global pequeno + eventos (publicar/assinar). Os módulos conversam por aqui, sem se importar em círculo.

const ouvintes = new Map();

/**
 * Assina um evento. Devolve a função que cancela a assinatura.
 * Eventos usados: "biblioteca:mudou", "tema:mudou", "autosave:status", "documento:aberto", "documento:fechado"
 */
export function ouvir(evento, fn) {
  if (!ouvintes.has(evento)) ouvintes.set(evento, new Set());
  ouvintes.get(evento).add(fn);
  return () => ouvintes.get(evento)?.delete(fn);
}

export function emitir(evento, dados) {
  const lista = ouvintes.get(evento);
  if (!lista) return;
  for (const fn of [...lista]) {
    try {
      fn(dados);
    } catch (erro) {
      console.error(`Erro no ouvinte de "${evento}":`, erro);
    }
  }
}

export const estado = {
  tela: "home", // "home" | "workspace" (leitor) | "editor" (texto ou planilha)
  docAbertoId: null,
  home: {
    aba: "recentes", // "recentes" | "favoritos" | "pastas"
    pastaId: null, // pasta aberta dentro da aba "pastas"
    busca: "",
    ordem: "abertoEm" // "abertoEm" | "nome" | "tamanho"
  }
};
