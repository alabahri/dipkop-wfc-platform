import type { Config } from "tailwindcss";

const config: Config = {
  darkMode: "class",
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        dipkop: {
          cream: "#FAF9F5",
          card: "#FFFFFF",
          border: "#E6E4DC",
          green: "#1B3A2D",
          greenDark: "#142B21",
          mint: "#EBF3EE",
          avail: "#46A05A",
          occupied: "#C84B42",
          reserved: "#D49B35",
          unavail: "#9CA3AF",
          darkBg: "#1A1B1A",
          darkCard: "#232523",
          darkSlot: "#222922",
        },
      },
      fontFamily: {
        sans: [
          "var(--font-jakarta)",
          "var(--font-inter)",
          "system-ui",
          "-apple-system",
          "sans-serif",
        ],
      },
    },
  },
  plugins: [require("@tailwindcss/typography")],
};

export default config;
