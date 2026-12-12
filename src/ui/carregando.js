// Tela de "Carregando..." por cima de tudo. Aceita chamadas aninhadas (só some quando todas terminam).
let contador = 0;
let el = null;

function garantir() {
  if (el) return el;
  el = document.createElement("div");
  el.className = "hidden fixed inset-0 z-[90] bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4";
  el.innerHTML = `
    <div class="superficie rounded-2xl p-6 max-w-xs w-full text-center shadow-2xl">
      <div class="w-11 h-11 mx-auto mb-3 border-4 border-blue-200 border-t-blue-600 rounded-full animate-spin"></div>
      <p data-titulo class="font-bold text-sm mb-1"></p>
      <p data-sub class="text-xs texto-suave break-words"></p>
    </div>`;
  document.body.appendChild(el);
  return el;
}

export function mostrarCarregando(titulo = "Carregando...", sub = "Tudo fica no seu aparelho") {
  const caixa = garantir();
  contador++;
  caixa.querySelector("[data-titulo]").textContent = titulo;
  caixa.querySelector("[data-sub]").textContent = sub;
  caixa.classList.remove("hidden");
}

export function atualizarCarregando(titulo, sub) {
  if (!el) return;
  if (titulo != null) el.querySelector("[data-titulo]").textContent = titulo;
  if (sub != null) el.querySelector("[data-sub]").textContent = sub;
}

export function esconderCarregando() {
  contador = Math.max(0, contador - 1);
  if (contador === 0 && el) el.classList.add("hidden");
}

/** Executa uma tarefa com a tela de carregando, garantindo que ela some no fim (mesmo com erro). */
export async function comCarregando(titulo, sub, tarefa) {
  mostrarCarregando(titulo, sub);
  try {
    return await tarefa();
  } finally {
    esconderCarregando();
  }
}
