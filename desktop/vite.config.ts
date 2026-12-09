// Standalone desktop build (plain SPA). Run: node desktop/build-installers.mjs, or
//   npx vite build -c desktop/vite.config.ts    (output stays outside the project by default).
// Nothing here is product-specific: name, version and cloud origin come from the environment
// or the root package.json, so a new deployment only sets variables (see .env.example).
import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { tanstackRouter } from "@tanstack/router-plugin/vite";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url));

/** Escapes text placed inside an HTML element. */
const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export default defineConfig(({ mode }) => {
  // Root .env first; real environment variables override it. Only VITE_*/DOCMIND_* values are inlined.
  const env = loadEnv(mode, here(".."), "");
  const pkg = JSON.parse(readFileSync(here("../package.json"), "utf8")) as { version?: string };
  const pick = (envKey: string, fromDotenv: string | undefined, fallback: string) =>
    process.env[envKey]?.trim() || fromDotenv?.trim() || fallback;

  const appName = pick("DOCMIND_APP_NAME", env.VITE_APP_NAME, "DocMind");
  const appVersion = pick("DOCMIND_VERSION", env.VITE_APP_VERSION, pkg.version || "0.0.0");
  // Empty means "Cloud AI is unavailable in this build"; the Settings page says so.
  const cloudOrigin = pick("DOCMIND_CLOUD_ORIGIN", env.VITE_CLOUD_ORIGIN, "").replace(/\/+$/, "");

  const define: Record<string, string> = {
    "import.meta.env.VITE_DESKTOP": JSON.stringify("1"),
    "import.meta.env.VITE_CLOUD_ORIGIN": JSON.stringify(cloudOrigin),
    "import.meta.env.VITE_APP_VERSION": JSON.stringify(appVersion),
    "import.meta.env.VITE_APP_NAME": JSON.stringify(appName),
    "import.meta.env.VITE_APP_SHORT_NAME": JSON.stringify(pick("DOCMIND_APP_SHORT_NAME", env.VITE_APP_SHORT_NAME, appName)),
    "import.meta.env.VITE_APP_TAGLINE": JSON.stringify(pick("DOCMIND_APP_TAGLINE", env.VITE_APP_TAGLINE, "Family document intelligence")),
    "import.meta.env.VITE_APP_DESCRIPTION": JSON.stringify(
      pick("DOCMIND_APP_DESCRIPTION", env.VITE_APP_DESCRIPTION, "Store your family's important documents and ask questions with cited answers."),
    ),
  };

  return {
    root: here("."),
    base: "./",
    envDir: here(".."),
    publicDir: process.env.DESKTOP_PUBLIC || here("../public"),
    define,
    plugins: [
      {
        // The window title before the SPA mounts; the routes set their own after that.
        name: "desktop-title",
        transformIndexHtml: (html) => html.replace(/<title>.*?<\/title>/, `<title>${escapeHtml(`${appName} Local`)}</title>`),
      },
      tanstackRouter({ target: "react", autoCodeSplitting: true, routesDirectory: here("./routes"), generatedRouteTree: here("./routeTree.gen.ts") }),
      react(),
      tailwindcss(),
    ],
    resolve: { alias: { "@": here("../src") } },
    build: { outDir: process.env.DESKTOP_OUT || "/tmp/pkg/web", emptyOutDir: true, chunkSizeWarningLimit: 4000 },
  };
});
