// Copia os mapas de caracteres (cmaps) e as fontes padrão do pdf.js para public/pdfjs/.
// Sem eles, PDFs com fontes não embutidas ou em chinês/japonês/coreano aparecem com letras erradas.
// Roda sozinho antes do "vite build" (veja o package.json). Nada é baixado: vem de node_modules.
import { cpSync, existsSync, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const raiz = join(dirname(fileURLToPath(import.meta.url)), "..");
const origem = join(raiz, "node_modules", "pdfjs-dist");
const destino = join(raiz, "public", "pdfjs");

if (!existsSync(origem)) {
  console.error("pdfjs-dist não instalado. Rode: npm install");
  process.exit(1);
}

mkdirSync(destino, { recursive: true });
for (const pasta of ["cmaps", "standard_fonts"]) {
  cpSync(join(origem, pasta), join(destino, pasta), { recursive: true });
}
console.log("pdf.js: cmaps e standard_fonts copiados para public/pdfjs/");
