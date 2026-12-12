// Coloca os filtros "Abrir com..." no AndroidManifest.xml gerado pelo "npx cap add android".
// Pode rodar várias vezes: se o marcador já existe, não mexe de novo.
// Uso: node scripts/patch-android.mjs
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const raiz = join(dirname(fileURLToPath(import.meta.url)), "..");
const manifesto = join(raiz, "android", "app", "src", "main", "AndroidManifest.xml");
const blocoArquivo = join(raiz, "android-config", "intent-filters.xml");
const MARCADOR = "DOCSTUDIO-ABRIR-COM";

if (!existsSync(manifesto)) {
  console.error("Não achei " + manifesto + ". Rode antes: npx cap add android");
  process.exit(1);
}

let xml = readFileSync(manifesto, "utf8");

// Teclado: a tela do app encolhe quando o teclado abre (a barra do editor fica logo acima dele)
if (!xml.includes("android:windowSoftInputMode")) {
  xml = xml.replace(/<activity\b/, '<activity\n            android:windowSoftInputMode="adjustResize"');
  writeFileSync(manifesto, xml, "utf8");
  console.log("AndroidManifest: windowSoftInputMode=adjustResize.");
}

if (xml.includes(MARCADOR)) {
  console.log("AndroidManifest já tem o 'Abrir com...'. Nada a fazer.");
  process.exit(0);
}

const bloco = readFileSync(blocoArquivo, "utf8").trimEnd();

// A atividade principal do Capacitor é a única <activity> do manifesto gerado.
const posFimAtividade = xml.indexOf("</activity>");
if (posFimAtividade < 0) {
  console.error("Não achei </activity> no AndroidManifest.xml.");
  process.exit(1);
}

const recuo = "            ";
const blocoRecuado = bloco
  .split("\n")
  .map((linha) => (linha.trim() ? recuo + linha : linha))
  .join("\n");

xml = xml.slice(0, posFimAtividade) + "\n" + blocoRecuado + "\n        " + xml.slice(posFimAtividade);
writeFileSync(manifesto, xml, "utf8");
console.log("AndroidManifest atualizado com os filtros 'Abrir com...'.");
