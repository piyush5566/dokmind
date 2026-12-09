import { describe, expect, it } from "vitest";
import { corsHeaders, parseOrigins, withCors } from "@/lib/cors";

describe("assist CORS", () => {
  it("falls back when unset and splits comma or space separated lists", () => {
    expect(parseOrigins(undefined, ["app://docmind"])).toEqual(["app://docmind"]);
    expect(parseOrigins("  ", ["app://docmind"])).toEqual(["app://docmind"]);
    expect(parseOrigins("https://a.example app://b, https://c.example", [])).toEqual([
      "https://a.example",
      "app://b",
      "https://c.example",
    ]);
  });

  it("echoes the request origin only when it is allowed", () => {
    const allowed = ["app://docmind"];
    expect(corsHeaders("app://docmind", allowed)["Access-Control-Allow-Origin"]).toBe("app://docmind");
    expect(corsHeaders("https://evil.example", allowed)["Access-Control-Allow-Origin"]).toBeUndefined();
    expect(corsHeaders(null, allowed)["Access-Control-Allow-Origin"]).toBeUndefined();
    expect(corsHeaders("https://anything.example", ["*"])["Access-Control-Allow-Origin"]).toBe("https://anything.example");
  });

  it("keeps status, body and other headers when applying CORS", async () => {
    const res = new Response(JSON.stringify({ error: "nope" }), {
      status: 401,
      headers: { "content-type": "application/json" },
    });
    const out = withCors(res, "app://docmind", ["app://docmind"]);
    expect(out.status).toBe(401);
    expect(out.headers.get("content-type")).toBe("application/json");
    expect(out.headers.get("Access-Control-Allow-Origin")).toBe("app://docmind");
    expect(out.headers.get("Vary")).toBe("Origin");
    expect(await out.json()).toEqual({ error: "nope" });
  });
});
