import type { Config } from "tailwindcss";

// Design tokens sourced directly from docs/02-design-system.md
const config: Config = {
  darkMode: "class",
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        // Backgrounds
        bg: {
          primary: "#0A0A0A",
          secondary: "#111111",
          elevated: "#181818",
          hover: "#202020",
        },
        // Borders (hairline only, per design system)
        border: {
          DEFAULT: "#2B2B2B",
        },
        // Text
        content: {
          primary: "#FFFFFF",
          secondary: "#E4E4E4",
          muted: "#B8B8B8",
        },
        // Accent — Surface's one real color
        teal: {
          DEFAULT: "#42F5C8",
          dark: "#008966",
          light: "#D0FFF6",
        },
        // Status
        danger: "#FF0066",
        warning: "#F5B942",
        info: "#59A8FF",
        // Surface Score bands
        score: {
          perfect: "#42F5C8", // 10
          high: "#D0FFF6", // 7–9
          mid: "#F5B942", // 4–6
          low: "#7A7A7A", // 1–3
          critical: "#FF0066",
        },
      },
      fontFamily: {
        sans: ["var(--font-urbanist)", "sans-serif"],
        mono: ["var(--font-jetbrains-mono)", "monospace"],
      },
      fontSize: {
        hero: ["48px", { lineHeight: "1.15", letterSpacing: "-0.02em" }],
        h1: ["36px", { lineHeight: "1.2", letterSpacing: "-0.01em" }],
        h2: ["28px", { lineHeight: "1.25", letterSpacing: "-0.01em" }],
        h3: ["22px", { lineHeight: "1.3" }],
        "card-title": ["18px", { lineHeight: "1.4" }],
        body: ["16px", { lineHeight: "1.5" }],
        small: ["14px", { lineHeight: "1.5" }],
        caption: ["12px", { lineHeight: "1.5" }],
      },
      borderRadius: {
        sm: "8px",
        DEFAULT: "8px",
        md: "10px", // buttons
        lg: "12px", // cards
        xl: "16px", // dialogs
        "2xl": "20px", // large panels
      },
      boxShadow: {
        card: "0 4px 16px rgba(0,0,0,0.15)",
        dialog: "0 12px 48px rgba(0,0,0,0.30)",
      },
      transitionDuration: {
        DEFAULT: "150ms",
      },
    },
  },
  plugins: [],
};

export default config;
