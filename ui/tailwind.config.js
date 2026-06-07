/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      colors: {
        canvas: {
          DEFAULT: "#f9fafb",
          panel: "#ffffff",
          border: "#e5e7eb",
          accent: "#ff6d5a",
        },
        n8n: {
          coral: "#ff6d5a",
          "coral-dark": "#e85a4a",
        },
      },
      boxShadow: {
        "n8n": "0 1px 3px rgba(0,0,0,0.06), 0 4px 12px rgba(0,0,0,0.04)",
        "n8n-hover": "0 4px 16px rgba(0,0,0,0.08), 0 8px 24px rgba(0,0,0,0.04)",
        "n8n-selected": "0 0 0 1px rgba(99,102,241,0.2), 0 8px 24px rgba(99,102,241,0.12)",
        panel: "0 1px 3px rgba(0,0,0,0.05)",
      },
      fontFamily: {
        sans: ["Inter", "system-ui", "-apple-system", "sans-serif"],
        mono: ["JetBrains Mono", "ui-monospace", "monospace"],
      },
    },
  },
  plugins: [],
};
