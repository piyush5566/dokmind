import { createFileRoute } from "@tanstack/react-router";
import { handleAssist } from "@/lib/ai/assist.server";

// The standalone desktop app runs at app://docmind; only that origin gets cross-origin access.
const CORS = { "Access-Control-Allow-Origin": "app://docmind", "Access-Control-Allow-Headers": "Authorization, Content-Type", "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Max-Age": "86400", Vary: "Origin" };
const withCors = (res: Response) => { const r = new Response(res.body, res); for (const [k, v] of Object.entries(CORS)) r.headers.set(k, v); return r; };

export const Route = createFileRoute("/api/assist")({
  server: { handlers: {
    OPTIONS: () => new Response(null, { status: 204, headers: CORS }),
    POST: async ({ request }) => (request.headers.get("Origin") === "app://docmind" ? withCors(await handleAssist(request)) : handleAssist(request)),
  } },
});
