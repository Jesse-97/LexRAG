/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,jsx}"],
  theme: {
    extend: {
      colors: {
        paper: "#F7F6F2",
        ink: {
          DEFAULT: "#1A1A17",
          soft: "#45443F",
          muted: "#7A7870",
          faint: "#B5B2A8",
        },
        line: "#E4E1D8",
        accent: {
          DEFAULT: "#2F4BD8",
          soft: "#EEF1FD",
          deep: "#2238A8",
        },
      },
      fontFamily: {
        sans: ["Inter", "system-ui", "-apple-system", "Segoe UI", "Roboto", "Helvetica", "Arial", "sans-serif"],
        serif: ["Iowan Old Style", "Charter", "Georgia", "Cambria", "Times New Roman", "serif"],
        mono: ["ui-monospace", "SFMono-Regular", "Menlo", "Consolas", "monospace"],
      },
      boxShadow: {
        card: "0 1px 0 rgba(26,26,23,0.04), 0 1px 3px rgba(26,26,23,0.06)",
        lift: "0 1px 0 rgba(26,26,23,0.04), 0 8px 24px -8px rgba(26,26,23,0.12)",
      },
      keyframes: {
        shimmer: { "100%": { transform: "translateX(100%)" } },
      },
      animation: {
        shimmer: "shimmer 1.4s infinite",
      },
    },
  },
  plugins: [],
};
