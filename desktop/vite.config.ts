// Standalone desktop build (plain SPA). Run: bunx vite build -c desktop/vite.config.ts. Output stays outside the project.
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { tanstackRouter } from "@tanstack/router-plugin/vite";
import { fileURLToPath } from "node:url";

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url));
export default defineConfig({
  root: here("."),
  base: "./",
  envDir: here(".."),
  publicDir: process.env.DESKTOP_PUBLIC || here("../public"),
  define: {
    "import.meta.env.VITE_DESKTOP": JSON.stringify("1"),
    "import.meta.env.VITE_CLOUD_ORIGIN": JSON.stringify(process.env.DOCMIND_CLOUD_ORIGIN || "https://pixel-perfect-prompt-543.lovable.app"),
    "import.meta.env.VITE_APP_VERSION": JSON.stringify(process.env.DOCMIND_VERSION || "1.1.0"),
  },
  plugins: [
    tanstackRouter({ target: "react", autoCodeSplitting: true, routesDirectory: here("./routes"), generatedRouteTree: here("./routeTree.gen.ts") }),
    react(),
    tailwindcss(),
  ],
  resolve: { alias: { "@": here("../src") } },
  build: { outDir: process.env.DESKTOP_OUT || "/tmp/pkg/web", emptyOutDir: true, chunkSizeWarningLimit: 4000 },
});
