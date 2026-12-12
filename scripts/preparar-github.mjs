// Monta a pasta "para-o-github" só com os arquivos que vão para o repositório.
// O site do GitHub aceita no máximo 100 arquivos por envio e não lê o .gitignore ao arrastar:
// pastas geradas (node_modules, dist, android, assets, public/pdfjs, tests/amostras) ficam de fora.
// Uso: node scripts/preparar-github.mjs   (ou dois cliques em Preparar_Para_GitHub.bat)
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, statSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const raiz = join(dirname(fileURLToPath(import.meta.url)), "..");
const destino = join(raiz, "para-o-github");
const LIMITE_SITE = 100;

// Caminhos (relativos à raiz, com "/") que nunca vão
const FORA = ["node_modules", "dist", "android", "assets", "saida", "public/pdfjs", "tests/amostras", "para-o-github",
  ".vscode", ".idea"];
const ARQUIVOS_FORA = [/\.apk$/i, /\.jks$/i, /\.keystore$/i, /^Thumbs\.db$/i, /^\.DS_Store$/];

function ficaDeFora(caminhoRelativo, nome) {
  const r = caminhoRelativo.split(sep).join("/");
  if (FORA.some((p) => r === p || r.startsWith(`${p}/`))) return true;
  return ARQUIVOS_FORA.some((re) => re.test(nome));
}

function listar(pasta, saida = []) {
  for (const nome of readdirSync(pasta)) {
    const completo = join(pasta, nome);
    const rel = relative(raiz, completo);
    if (ficaDeFora(rel, nome)) continue;
    if (statSync(completo).isDirectory()) listar(completo, saida);
    else saida.push(rel);
  }
  return saida;
}

const arquivos = listar(raiz);
if (existsSync(destino)) rmSync(destino, { recursive: true, force: true });
mkdirSync(destino, { recursive: true });
for (const rel of arquivos) {
  const alvo = join(destino, rel);
  mkdirSync(dirname(alvo), { recursive: true });
  cpSync(join(raiz, rel), alvo);
}

const obrigatorios = [".github/workflows/build-apk.yml", "package.json", "package-lock.json", "index.html",
  "vite.config.js", "capacitor.config.ts", "src/main.js", "scripts/patch-android.mjs", "android-config/intent-filters.xml",
  "public/icone.svg"];
const faltando = obrigatorios.filter((f) => !existsSync(join(destino, f)));

console.log("");
console.log(`Pasta pronta: ${destino}`);
console.log(`Arquivos: ${arquivos.length} (o site do GitHub aceita até ${LIMITE_SITE} por envio)`);
if (faltando.length) {
  console.log("ATENÇÃO, faltam arquivos obrigatórios:");
  faltando.forEach((f) => console.log("  - " + f));
  process.exitCode = 1;
} else if (arquivos.length > LIMITE_SITE) {
  console.log("ATENÇÃO: passou de 100. Envie em duas vezes: primeiro a pasta src, depois o resto.");
} else {
  console.log("Tudo certo. Abra a pasta, selecione tudo (Ctrl+A) e arraste para a página do GitHub.");
}
console.log("");
console.log("LEMBRETE: o site do GitHub NÃO envia arquivos que começam com ponto (.github e .gitignore).");
console.log("O robô .github/workflows/build-apk.yml tem de ser criado pelo site: Add file > Create new file");
console.log("(passo 5 do README). Só precisa fazer de novo se esse arquivo mudar.");
