import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        win: {
          chrome: "#d6e4f7",
          bar: "#eef4fc",
          border: "#7ba1c7",
          dark: "#1f4e79",
          workspace: "#4a7ebb",
          blue: "#0a5ea8",
        },
      },
      fontFamily: {
        ui: ["Segoe UI", "Tahoma", "Verdana", "sans-serif"],
      },
    },
  },
  plugins: [],
};

export default config;
