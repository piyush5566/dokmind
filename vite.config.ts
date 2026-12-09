// @lovable.dev/vite-tanstack-config already includes the following — do NOT add them manually
// or the app will break with duplicate plugins:
//   - TanStack devtools (dev-only, first), tanstackStart, viteReact, tailwindcss, tsConfigPaths,
//     nitro (build-only using cloudflare as a default target), VITE_* env injection, @ path alias,
//     React/TanStack dedupe, error logger plugins, and sandbox detection (port/host/strictPort).
// Never set ssr.external or resolve.external: the Worker has no runtime module resolution, so
// the build fails. Never add compression (compressPublicAssets, vite-plugin-compression):
// hosting already compresses at the edge.
// You can pass additional config via defineConfig({ vite: { ... }, etc... }) if needed.
import { defineConfig } from "@lovable.dev/vite-tanstack-config";
import { VitePWA } from "vite-plugin-pwa";
import { readFileSync } from "node:fs";

// The app version shown in Settings comes from package.json, so a release bumps one number.
const { version } = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8")) as { version: string };

export default defineConfig({
  tanstackStart: {
    // Redirect TanStack Start's bundled server entry to src/server.ts (our SSR error wrapper).
    // nitro/vite builds from this
    server: { entry: "server" },
  },
  vite: {
    define: { "import.meta.env.VITE_APP_VERSION": JSON.stringify(version) },
    plugins: [
      // Offline support for the installed app. Registration happens only in src/lib/pwa.ts.
      VitePWA({
        strategies: "generateSW",
        registerType: "autoUpdate",
        injectRegister: null,
        manifest: false,
        filename: "sw.js",
        outDir: "dist/client",
        devOptions: { enabled: false },
        workbox: {
          // Precache only small essentials; other app files are cached as they load (code-highlighting grammars would add ~15 MB).
          globPatterns: ["assets/pdf.worker*.mjs", "manifest.webmanifest", "icon-*.png", "favicon.png"],
          maximumFileSizeToCacheInBytes: 8 * 1024 * 1024,
          navigateFallback: null,
          runtimeCaching: [
            { urlPattern: ({ request, url }) => request.mode === "navigate" && !url.pathname.startsWith("/~oauth") && !url.pathname.startsWith("/api/"), handler: "NetworkFirst", options: { cacheName: "pages", networkTimeoutSeconds: 4 } },
            { urlPattern: ({ url, sameOrigin }) => sameOrigin && url.pathname.startsWith("/assets/"), handler: "CacheFirst", options: { cacheName: "assets", expiration: { maxEntries: 300 } } },
            // Built-in reader engine and language data (downloaded once, then works offline).
            { urlPattern: ({ url }) => url.hostname === "cdn.jsdelivr.net" || url.hostname === "tessdata.projectnaptha.com" || url.hostname.endsWith("fonts.gstatic.com") || url.hostname === "fonts.googleapis.com", handler: "CacheFirst", options: { cacheName: "ocr", expiration: { maxEntries: 30 } } },
          ],
        },
      }),
    ],
  },
});
