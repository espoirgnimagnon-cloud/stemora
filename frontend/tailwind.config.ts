import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        stemora: {
          bg: "#090B12",
          surface: "#111522",
          card: "#171D2B",
          violet: "#8B5CF6",
          cyan: "#22D3EE",
          lavender: "#A78BFA",
          text: "#F8FAFC",
          muted: "#94A3B8",
          success: "#22C55E",
          error: "#EF4444",
        },
      },
      fontFamily: {
        sans: ["var(--font-inter)", "Inter", "system-ui", "sans-serif"],
        mono: ["var(--font-mono)", "JetBrains Mono", "ui-monospace", "monospace"],
      },
      backgroundImage: {
        "studio-glow":
          "radial-gradient(circle at 50% 0%, rgba(139, 92, 246, 0.16), rgba(34, 211, 238, 0.05) 45%, transparent 75%)",
      },
    },
  },
  plugins: [],
};

export default config;
