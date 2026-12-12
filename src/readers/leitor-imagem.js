// Leitor de imagem: ajustar à tela, zoom (botões, pinça e Ctrl+roda) e girar.

export async function criarLeitorImagem(ctx) {
  let area = null;
  let caixa = null;
  let img = null;
  let url = null;
  let zoom = 1;
  let giro = 0;
  let pinca = null;

  function aplicar() {
    if (!img || !img.naturalWidth) return;
    const deitada = giro % 180 !== 0;
    const larguraBase = deitada ? img.naturalHeight : img.naturalWidth;
    const alturaBase = deitada ? img.naturalWidth : img.naturalHeight;
    const estilo = getComputedStyle(caixa);
    const livreL = caixa.clientWidth - (parseFloat(estilo.paddingLeft) + parseFloat(estilo.paddingRight));
    const livreA = caixa.clientHeight - (parseFloat(estilo.paddingTop) + parseFloat(estilo.paddingBottom));
    const ajuste = Math.min(livreL / larguraBase, livreA / alturaBase, 1);
    const escala = ajuste * zoom;
    img.style.width = `${img.naturalWidth * escala}px`;
    img.style.height = `${img.naturalHeight * escala}px`;
    img.style.transform = `rotate(${giro}deg)`;
    // Espaço extra para a imagem girada não ficar cortada
    const caixaL = (deitada ? img.naturalHeight : img.naturalWidth) * escala;
    const caixaA = (deitada ? img.naturalWidth : img.naturalHeight) * escala;
    img.style.margin = `${Math.max(0, (caixaA - img.naturalHeight * escala) / 2)}px ${Math.max(0, (caixaL - img.naturalWidth * escala) / 2)}px`;
  }

  function definirZoom(novo) {
    zoom = Math.max(0.2, Math.min(8, novo));
    aplicar();
  }

  const leitor = {
    tipo: "imagem",
    recursos: { tipografia: false, paginado: false, busca: false, sumario: false, autoRolagem: false },

    async montar(elemento) {
      area = elemento;
      caixa = document.createElement("div");
      caixa.className = "imagem-area";
      caixa.style.touchAction = "pan-x pan-y";
      url = URL.createObjectURL(ctx.conteudo.blob);
      img = document.createElement("img");
      img.alt = ctx.doc.nome;
      img.src = url;
      caixa.appendChild(img);
      area.appendChild(caixa);
      await img.decode().catch(() => {});
      aplicar();
      caixa.addEventListener("click", () => ctx.aoToqueCentro());
      caixa.addEventListener("wheel", (e) => {
        if (!e.ctrlKey) return;
        e.preventDefault();
        definirZoom(zoom * (e.deltaY < 0 ? 1.1 : 0.9));
      }, { passive: false });
      caixa.addEventListener("touchstart", (e) => {
        if (e.touches.length === 2) {
          pinca = { d: Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY), z: zoom };
        }
      }, { passive: true });
      caixa.addEventListener("touchmove", (e) => {
        if (!pinca || e.touches.length !== 2) return;
        e.preventDefault();
        const d = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
        definirZoom(pinca.z * (d / pinca.d));
      }, { passive: false });
      caixa.addEventListener("touchend", () => {
        pinca = null;
      }, { passive: true });
      window.addEventListener("resize", aplicar);
    },

    aplicarConfig() {},
    modo: () => "rolagem",
    palavrasTotal: () => 0,
    extras() {
      return [
        { icone: "rotate-ccw", rotulo: "Girar à esquerda", acao: () => { giro = (giro + 270) % 360; aplicar(); } },
        { icone: "zoom-out", rotulo: "Diminuir", acao: () => definirZoom(zoom / 1.25) },
        { icone: "maximize-2", rotulo: "Ajustar à tela", acao: () => definirZoom(1) },
        { icone: "zoom-in", rotulo: "Aumentar", acao: () => definirZoom(zoom * 1.25) },
        { icone: "rotate-cw", rotulo: "Girar à direita", acao: () => { giro = (giro + 90) % 360; aplicar(); } }
      ];
    },
    async sumario() {
      return [];
    },
    irPara() {},
    capituloAtual: () => "",
    progresso: () => ({ fracao: 1, pagina: 1, total: 1 }),
    irParaFracao() {},
    proximaPagina() {},
    paginaAnterior() {},
    avancarAuto: () => false,
    posicao: () => ({ modo: "imagem", fracao: 1 }),
    async restaurar() {},
    async buscar() {
      return { total: 0 };
    },
    irParaResultado: () => ({ indice: -1, total: 0 }),
    resultadoAtual: () => ({ indice: -1, total: 0 }),
    limparBusca() {},
    destruir() {
      window.removeEventListener("resize", aplicar);
      if (url) URL.revokeObjectURL(url);
      if (caixa) caixa.remove();
    }
  };
  return leitor;
}
