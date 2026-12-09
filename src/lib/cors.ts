/**
 * CORS for the stateless Cloud AI endpoints. The browser app calls them same-origin, so only
 * non-browser origins (the bundled desktop app) need an allow decision. Configure with the
 * server-side ASSIST_ORIGINS variable: a comma-separated list, or `*` to accept any origin.
 */

const HEADERS = {
  "Access-Control-Allow-Headers": "Authorization, Content-Type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Max-Age": "86400",
  Vary: "Origin",
};

/** Splits a comma/space separated list; falls back when unset. `["*"]` accepts every origin. */
export function parseOrigins(value: string | undefined, fallback: string[]): string[] {
  const list = (value ?? "")
    .split(/[\s,]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  return list.length ? list : fallback;
}

/** CORS headers for `origin`, or headers without an allow-origin when it is not permitted. */
export function corsHeaders(origin: string | null, allowed: string[]): Record<string, string> {
  if (origin && (allowed.includes("*") || allowed.includes(origin))) return { ...HEADERS, "Access-Control-Allow-Origin": origin };
  return { ...HEADERS };
}

/** Copies `res` with CORS headers applied, preserving status, body and any other headers. */
export function withCors(res: Response, origin: string | null, allowed: string[]): Response {
  const out = new Response(res.body, res);
  for (const [k, v] of Object.entries(corsHeaders(origin, allowed))) out.headers.set(k, v);
  return out;
}
