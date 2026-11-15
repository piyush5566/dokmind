import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

// The standalone desktop app must not load cloud code up front: only the lazy routing/cloud adapter may touch it.
const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(dir, e.name)) : /\.tsx?$/.test(e.name) && !e.name.endsWith(".test.ts") && !e.name.endsWith(".gen.ts") ? [join(dir, e.name)] : []));
const FORBIDDEN = /^import\s(?!type)[^;]*from\s+["'](@\/integrations\/supabase|@\/lib\/ai\/|@\/lib\/ingest|@\/lib\/privacy|@\/hooks\/use-user|@\/components\/app\/AppShell)/m;

describe("desktop bundle imports", () => {
  for (const f of [...files("desktop"), ...files("src/components/local"), ...files("src/lib/local"), "src/components/app/Logo.tsx"]) {
    it(`${f} has no static cloud imports`, () => expect(readFileSync(f, "utf8")).not.toMatch(FORBIDDEN));
  }
});
