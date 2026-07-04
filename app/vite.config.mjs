import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

function normalizeBasePath(value) {
  if (!value || value.trim() === "" || value.trim() === "/") return "/";

  const trimmed = value.trim().replace(/^\/+|\/+$/g, "");
  return `/${trimmed}/`;
}

const base = normalizeBasePath(process.env.VITE_BASE_PATH);
const baseFolder = base === "/" ? "" : base.replace(/^\/|\/$/g, "");

export default defineConfig({
  base,
  build: {
    outDir: baseFolder ? `dist/${baseFolder}` : "dist",
  },
  optimizeDeps: {
    include: ["react", "react-dom/client"],
  },
  server: {
    warmup: {
      clientFiles: ["./src/main.tsx"],
    },
  },
  plugins: [react()],
});
