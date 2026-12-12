// DocStudio PRO — ponto de entrada.
import "./styles/main.css";
import { iniciarPlataforma } from "./core/plataforma.js";
import { iniciarTema } from "./core/tema.js";
import { ouvir } from "./core/estado.js";
import { iniciarAbrirCom } from "./core/arquivos-nativos.js";
import { pedirArmazenamentoPersistente } from "./storage/banco.js";
import { montarHome } from "./ui/home.js";
import { importarDaUrl, ativarArrastarSoltar } from "./ui/importar.js";
import { mostrarToast } from "./ui/toast.js";

async function iniciar() {
  iniciarTema();
  montarHome();
  ouvir("navegar:home", montarHome);

  await iniciarPlataforma({ aoSairPedido: () => mostrarToast("Toque em Voltar de novo para sair", "info", 1800) });
  ativarArrastarSoltar(document.body);
  await iniciarAbrirCom((url) => importarDaUrl(url));

  const persistente = await pedirArmazenamentoPersistente();
  if (!persistente) console.info("Armazenamento não persistente: o sistema pode limpar se faltar espaço.");
}

window.addEventListener("unhandledrejection", (e) => {
  console.error("Erro não tratado:", e.reason);
  mostrarToast("Algo deu errado: " + ((e.reason && e.reason.message) || e.reason), "erro", 4500);
});

iniciar();
