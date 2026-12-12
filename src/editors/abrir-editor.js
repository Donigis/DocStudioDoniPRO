// Decide quem abre o documento (leitor ou editor) e prepara o conteúdo do editor.
// Os editores são carregados só quando usados (o TipTap e a planilha não pesam na abertura do app).
import { obterDocumento, obterConteudo } from "../storage/banco.js";
import { mostrarToast } from "../ui/toast.js";
import { comCarregando } from "../ui/carregando.js";

const TEXTO_EDITAVEL = new Set(["texto", "markdown", "html", "rtf", "docx", "odt"]);

/** Dá para editar? (PDF, EPUB, imagem, PPTX e código só abrem no leitor) */
export function podeEditar(doc) {
  return Boolean(doc) && (doc.tipo === "planilha" || TEXTO_EDITAVEL.has(doc.tipo));
}

/** Abre no editor (texto ou planilha). */
export async function abrirEditor(id) {
  const [doc, conteudo] = await Promise.all([obterDocumento(id), obterConteudo(id)]);
  if (!doc || !conteudo) {
    mostrarToast("Documento não encontrado", "erro");
    return;
  }
  if (!podeEditar(doc)) {
    mostrarToast("Esse formato só abre para leitura", "aviso");
    return;
  }
  try {
    if (doc.tipo === "planilha") {
      const dados = await import("./planilha-dados.js");
      let planilha = conteudo.planilha;
      let aviso = "";
      if (!planilha && conteudo.blob) {
        const r = await comCarregando("Abrindo a planilha...", doc.nome, () => dados.planilhaDeArquivo(conteudo.blob, doc.ext));
        planilha = r.planilha;
        if (r.cortada) {
          aviso = `Planilha muito grande: abri as primeiras ${dados.LIMITE_LINHAS.toLocaleString("pt-BR")} linhas e ` +
            `${dados.LIMITE_COLUNAS} colunas. O arquivo original continua inteiro.`;
        }
      }
      const { abrirEditorPlanilha } = await import("./editor-planilha.js");
      await abrirEditorPlanilha(id, { planilha: planilha || dados.planilhaVazia(), aviso });
      return;
    }
    let html = conteudo.html;
    const primeiraEdicao = html == null && Boolean(conteudo.blob);
    if (html == null) {
      const { converterParaHtml } = await import("../readers/conversores.js");
      html = conteudo.blob ? (await comCarregando("Preparando para editar...", doc.nome,
        () => converterParaHtml(doc, conteudo))).html : "<p></p>";
    }
    const { abrirEditorTexto } = await import("./editor-texto.js");
    await abrirEditorTexto(id, { html });
    if (primeiraEdicao) {
      mostrarToast("As mudanças ficam salvas no app. Para levar o arquivo para fora, use ⋮ › Exportar.", "info", 5000);
    }
  } catch (erro) {
    console.error("Falha ao abrir o editor:", erro);
    mostrarToast("Não deu para abrir no editor: " + ((erro && erro.message) || erro), "erro", 5000);
  }
}

/** Da biblioteca: o que foi criado no app abre no editor; arquivo recebido abre no leitor. */
export async function abrirNoModoCerto(id) {
  const doc = await obterDocumento(id);
  if (doc && doc.origem === "novo" && podeEditar(doc)) {
    await abrirEditor(id);
    return;
  }
  const { abrirDocumento } = await import("../ui/workspace.js");
  await abrirDocumento(id);
}
