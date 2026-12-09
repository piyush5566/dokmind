import { createFileRoute } from "@tanstack/react-router";
import { handleAssist } from "@/lib/ai/assist.server";
import { parseOrigins, withCors } from "@/lib/cors";

// Cross-origin access is for the bundled desktop app (app://docmind by default).
// Override with ASSIST_ORIGINS="https://app.example.com,app://otherapp" or "*".
const DEFAULT_ORIGINS = ["app://docmind"];
const allowed = () => parseOrigins(typeof process !== "undefined" ? process.env["ASSIST_ORIGINS"] : undefined, DEFAULT_ORIGINS);

export const Route = createFileRoute("/api/assist")({
  server: { handlers: {
    OPTIONS: ({ request }) => withCors(new Response(null, { status: 204 }), request.headers.get("origin"), allowed()),
    POST: async ({ request }) => withCors(await handleAssist(request), request.headers.get("origin"), allowed()),
  } },
});
