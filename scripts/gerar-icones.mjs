// Gera as imagens de origem que o @capacitor/assets pede, a partir de UM arquivo: public/icone.svg
// Saída em assets/: icon-only.png, icon-foreground.png, icon-background.png, splash.png, splash-dark.png
// Depois rode: npx capacitor-assets generate --android
// (o "sharp" já vem junto com o @capacitor/assets)
import sharp from "sharp";
import { mkdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const raiz = join(dirname(fileURLToPath(import.meta.url)), "..");
const origem = join(raiz, "public", "icone.svg");
const destino = join(raiz, "assets");
mkdirSync(destino, { recursive: true });

const svg = readFileSync(origem);
const COR_FUNDO = "#1e40af";
const COR_FUNDO_ESCURO = "#020617";

async function logo(tamanho) {
  return sharp(svg, { density: 384 }).resize(tamanho, tamanho).png().toBuffer();
}

async function fundo(tamanho, cor) {
  return sharp({ create: { width: tamanho, height: tamanho, channels: 4, background: cor } });
}

// Ícone completo (aparelhos antigos)
await sharp(await logo(1024)).toFile(join(destino, "icon-only.png"));

// Ícone adaptável: o desenho ocupa ~66% no centro (zona segura do Android)
await sharp({ create: { width: 1024, height: 1024, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
  .composite([{ input: await logo(680), gravity: "center" }])
  .png()
  .toFile(join(destino, "icon-foreground.png"));

await (await fundo(1024, COR_FUNDO)).png().toFile(join(destino, "icon-background.png"));

// Splash 2732x2732 com o logo no centro
await (await fundo(2732, COR_FUNDO))
  .composite([{ input: await logo(820), gravity: "center" }])
  .png()
  .toFile(join(destino, "splash.png"));

await (await fundo(2732, COR_FUNDO_ESCURO))
  .composite([{ input: await logo(820), gravity: "center" }])
  .png()
  .toFile(join(destino, "splash-dark.png"));

console.log("Imagens geradas em assets/. Agora: npx capacitor-assets generate --android");
