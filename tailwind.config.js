/** @type {import('tailwindcss').Config} */
export default {
  darkMode: "class",
  content: ["./index.html", "./src/**/*.{js,ts,html}"],
  theme: {
    extend: {
      fontFamily: {
        sans: ["Inter", "system-ui", "sans-serif"],
        serif: ["Merriweather", "Georgia", "serif"],
        mono: ["\"JetBrains Mono\"", "ui-monospace", "monospace"],
        dyslexic: ["OpenDyslexic", "sans-serif"]
      },
      colors: {
        // Cores dos temas de leitura (usadas por classes como bg-sepia-papel)
        sepia: { papel: "#f4ecd8", tinta: "#5b4636", borda: "#e0d3b8" },
        amoled: { fundo: "#000000", tinta: "#d4d4d4" }
      },
      spacing: {
        "safe-t": "env(safe-area-inset-top)",
        "safe-b": "env(safe-area-inset-bottom)",
        "safe-l": "env(safe-area-inset-left)",
        "safe-r": "env(safe-area-inset-right)"
      },
      minHeight: { toque: "44px" },
      minWidth: { toque: "44px" }
    }
  },
  plugins: []
};
