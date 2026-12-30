import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{js,ts,jsx,tsx,mdx}"],
  theme: {
    extend: {
      colors: {
        brand: {
          50: "#eef7f4",
          100: "#d5ece4",
          500: "#0f8a6a",
          600: "#0b6f56",
          700: "#095846",
          900: "#06382d",
        },
      },
    },
  },
  plugins: [],
};

export default config;
