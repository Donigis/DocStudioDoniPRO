# DocStudio PRO

Leitor e editor de documentos para Android, 100% offline. Feito com Vite, Tailwind e Capacitor 8.
O APK é compilado pelo GitHub, sem precisar instalar o Android Studio no seu PC.

## O que o app faz

- **Biblioteca:** recentes, favoritos, pastas e busca. Abre arquivos pelo seletor ou pelo "Abrir com..." de outros apps.
- **Leitura:** PDF, EPUB, Word (DOCX), ODT, PowerPoint (PPTX), RTF, Markdown, HTML, TXT, código, Excel/CSV e imagens.
  Temas, fonte, tamanho, modo rolagem ou páginas, sumário, busca, leitura automática e tela cheia.
- **Anotações:** destaque em 4 cores, notas, marcadores e exportação das anotações.
- **Voz:** lê o documento em voz alta, destacando o parágrafo que está sendo lido.
- **Editor de texto:** títulos, negrito, cores, marca-texto, listas, tarefas, tabelas, imagens e links.
- **Planilha:** fórmulas em português (`=SOMA(A1:A10)`, `=SE(...)`, `=SOMASE(...)`), várias abas, ordenar e
  inserir/excluir linhas e colunas.
- **Exportar:** PDF, Word (.docx), página web, Markdown, TXT, Excel (.xlsx) e CSV. Depois você escolhe salvar em
  Documentos ou compartilhar (WhatsApp, e-mail, Drive...).
- Tudo fica salvo no aparelho, sem internet e sem conta.

Para quem vai mexer no código: leia `ESTADO-DO-PROJETO.md` (resumo, o que já foi testado e o que falta) e depois
`ARQUITETURA.md` (detalhes de cada parte).

## O que você precisa

- Uma conta grátis no GitHub (https://github.com).
- Esta pasta `DocStudioPRO` no seu computador.
- No celular: permitir "Instalar apps desconhecidos" no navegador ou no app de arquivos.

Você não precisa instalar o Git. O envio é feito pelo próprio site do GitHub.

## Passo 1: criar o repositório

1. Entre no GitHub e clique em **+** (canto de cima) → **New repository**.
2. Em *Repository name*, escreva `DocStudioPRO`.
3. Escolha **Private** (só você vê) ou **Public**.
4. **Não** marque "Add a README". Clique em **Create repository**.

## Passo 2: subir os arquivos

O site do GitHub aceita **no máximo 100 arquivos por envio** e, ao arrastar, não sabe quais pastas são geradas
sozinhas (`node_modules`, `dist`, `public/pdfjs`...). Por isso existe um ajudante que separa só o que precisa ir.

1. Na pasta `DocStudioPRO`, dê dois cliques em **`Preparar_Para_GitHub.bat`**. Ele cria a pasta `para-o-github`
   (uns 65 arquivos), diz se está tudo certo e abre a pasta. Precisa do Node.js instalado no PC.
2. Na página do repositório, clique no link **uploading an existing file** (ou, num repositório que já tem
   arquivos, **Add file** → **Upload files**).
3. Dentro da pasta `para-o-github`, aperte **Ctrl+A** e arraste tudo para a página do GitHub. Use o Chrome ou o
   Edge (eles mantêm as subpastas).
4. Espere a lista de arquivos terminar de carregar e clique em **Commit changes**.
5. **O site ignora arquivos e pastas que começam com ponto**, então o robô que compila o APK
   (`.github/workflows/build-apk.yml`) não vai no arrastar. Crie esse arquivo pelo site, uma vez só:
   1. No repositório, clique em **Add file** → **Create new file**.
   2. No nome, escreva `.github/workflows/build-apk.yml` (as barras criam as pastas sozinhas).
   3. No PC, abra `para-o-github\.github\workflows\build-apk.yml` no Bloco de Notas, aperte Ctrl+A e Ctrl+C,
      e cole na área grande da página.
   4. Clique em **Commit changes**. A compilação começa sozinha (aba **Actions**).

Para atualizar depois: rode o `.bat` de novo e arraste a pasta `para-o-github` inteira outra vez. Os arquivos com o
mesmo nome são substituídos. O robô só precisa ser criado de novo se ele mudar (aí, abra o arquivo no GitHub, clique
no lápis ✏️, apague tudo e cole o novo).

Confira se estes itens aparecem na raiz do repositório:
`.github/`, `android-config/`, `public/`, `scripts/`, `src/`, `capacitor.config.ts`, `index.html`, `package.json`,
`package-lock.json`, `postcss.config.js`, `tailwind.config.js` e `vite.config.js`.

## Passo 3: compilar o APK

O envio dos arquivos já inicia a compilação. Para iniciar de novo quando quiser:

1. Clique na aba **Actions** do repositório.
2. À esquerda, clique em **Compilar APK**.
3. Clique em **Run workflow**. Se quiser um link de download direto para o celular, marque
   **Publicar o APK também em Releases**.
4. Clique no botão verde **Run workflow**.

A compilação leva de 6 a 12 minutos. Quando terminar, aparece um círculo verde ✓.
Um X vermelho indica erro: clique nele e depois no passo vermelho para ver a mensagem.

## Passo 4: baixar e instalar no celular

**Opção A: Artifacts.** Exige estar logado no GitHub.
1. Em **Actions**, clique na compilação com ✓.
2. Embaixo, em **Artifacts**, baixe **DocStudio-PRO-apk**. O arquivo vem como `.zip`.
3. Descompacte o `.zip`. Dentro dele está o `DocStudio-PRO.apk`.

**Opção B: Releases.** Mais fácil no celular. Só aparece se você marcou a opção no Passo 3.
1. No celular, abra o repositório no navegador → **Releases** (lado direito da página).
2. Toque em `DocStudio-PRO.apk`.

**Instalar:**
1. Abra o `.apk`.
2. Se o Android pedir, permita **Instalar apps desconhecidos** para o navegador ou para o app de arquivos.
3. Toque em **Instalar**.

Para atualizar, instale o APK novo por cima do antigo. Os documentos salvos ficam guardados.
Isso só funciona se os dois APKs forem do mesmo tipo: todos debug, ou todos release com a mesma chave.

## Ícone e tela de abertura

O ícone vem de um único arquivo: `public/icone.svg`. Para trocar o ícone, troque esse arquivo e envie de novo.
O GitHub Actions roda sozinho:

```
node scripts/gerar-icones.mjs          # cria assets/icon-*.png e assets/splash*.png a partir do SVG
npx capacitor-assets generate --android
```

## "Abrir com..." no Android

Os filtros ficam em `android-config/intent-filters.xml`. O script `scripts/patch-android.mjs` coloca esses filtros
no `AndroidManifest.xml` sempre que a pasta `android/` é criada.
O arquivo `android-config/AndroidManifest.referencia.xml` mostra como o manifesto fica no final.

## Testar no PC (opcional)

Precisa do Node.js 22 ou mais novo.

```
npm install
npm run dev
```

Abra o endereço que aparecer (por exemplo, http://localhost:5173). No navegador funciona tudo, menos os recursos
nativos do Android (voz nativa, compartilhar, barra de status).

## APK assinado (para a Play Store)

O arquivo `.github/workflows/build-apk.yml` já tem o bloco **APK RELEASE ASSINADO**, desativado com `#`.
As instruções estão no próprio arquivo: gerar a chave, criar os 4 *secrets* no GitHub e tirar os `#`.
Guarde o arquivo `.jks` e as senhas. Sem eles, você não consegue atualizar o app na Play Store.

## Comandos

| Comando | O que faz |
|---|---|
| `npm run dev` | Abre o app no navegador para testar |
| `npm run build` | Copia as fontes do leitor de PDF para `public/pdfjs/` e gera a pasta `dist/` |
| `npm run android:init` | Cria a pasta `android/`, aplica o "Abrir com...", gera os ícones e sincroniza |
| `npm run cap:sync` | Gera o `dist/` de novo e copia para o `android/` |
| `npm run icones` | Gera os ícones e o splash a partir do `public/icone.svg` |
