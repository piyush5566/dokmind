import { describe, expect, it } from "vitest";
import { DEFAULT_AI } from "@/lib/local/ai";
import { originSteps, pullCommands } from "@/lib/local/ai-setup";

describe("AI setup guide", () => {
  it("tells users to pull exactly the models the app uses by default", () => {
    expect(pullCommands).toEqual([`ollama pull ${DEFAULT_AI.chatModel}`, `ollama pull ${DEFAULT_AI.embedModel}`]);
  });
  it("allows the given site on every OS", () => {
    for (const s of originSteps("https://x.test")) expect(s.cmd + s.after).toContain("https://x.test");
  });
});
