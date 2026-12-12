// Avisos rápidos no rodapé.
const CORES = {
  info: "bg-slate-800 text-white dark:bg-slate-100 dark:text-slate-900",
  sucesso: "bg-emerald-600 text-white",
  erro: "bg-rose-600 text-white",
  aviso: "bg-amber-500 text-slate-950"
};

/**
 * @param {string} mensagem
 * @param {"info"|"sucesso"|"erro"|"aviso"} tipo
 * @param {number} duracao  em ms
 */
export function mostrarToast(mensagem, tipo = "info", duracao = 2800) {
  const caixa = document.getElementById("toast-container");
  if (!caixa) return;
  const el = document.createElement("div");
  el.setAttribute("role", tipo === "erro" ? "alert" : "status");
  el.className = `px-4 py-3 rounded-xl text-sm font-semibold shadow-lg text-center transition-all duration-300
    translate-y-2 opacity-0 ${CORES[tipo] || CORES.info}`;
  el.textContent = mensagem;
  caixa.appendChild(el);
  while (caixa.children.length > 3) caixa.firstElementChild.remove();
  requestAnimationFrame(() => el.classList.remove("translate-y-2", "opacity-0"));
  setTimeout(() => {
    el.classList.add("translate-y-2", "opacity-0");
    setTimeout(() => el.remove(), 300);
  }, duracao);
}
