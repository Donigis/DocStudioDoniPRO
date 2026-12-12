import { defineConfig } from "vite";

// Build padrão em dist/ (o Capacitor copia essa pasta para dentro do APK).
// base "./" deixa todos os caminhos relativos: funciona no WebView do Android e abrindo o dist/ direto.
export default defineConfig({
  base: "./",
  build: {
    outDir: "dist",
    emptyOutDir: true,
    target: "es2020",
    sourcemap: false,
    chunkSizeWarningLimit: 4000,
    assetsInlineLimit: 0,
    rollupOptions: {
      output: {
        // O worker do pdf.js vem como .mjs. O servidor interno do Android pode não mandar o tipo "JavaScript"
        // para .mjs, e o navegador recusa worker de módulo sem esse tipo: sai como .js.
        assetFileNames(info) {
          const nome = (info.names && info.names[0]) || info.name || "";
          return nome.endsWith(".mjs") ? "assets/[name]-[hash].js" : "assets/[name]-[hash][extname]";
        },
        // Bibliotecas pesadas em arquivos próprios: a tela inicial abre rápido e cada leitor carrega sob demanda.
        manualChunks(id) {
          if (!id.includes("node_modules")) return undefined;
          if (id.includes("pdfjs-dist")) return "lib-pdf";
          if (id.includes("epubjs")) return "lib-epub";
          if (id.includes("xlsx")) return "lib-xlsx";
          if (id.includes("mammoth")) return "lib-docx-leitura";
          if (id.includes("/docx/")) return "lib-docx-escrita";
          if (id.includes("@tiptap") || id.includes("prosemirror")) return "lib-editor";
          if (id.includes("html2pdf") || id.includes("jspdf") || id.includes("html2canvas")) return "lib-html2pdf";
          if (id.includes("highlight.js")) return "lib-highlight";
          return undefined;
        }
      }
    }
  },
  optimizeDeps: {
    include: ["dexie", "lucide"]
  },
  server: {
    port: 5173,
    strictPort: false
  }
});
