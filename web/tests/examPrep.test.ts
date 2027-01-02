import { describe, expect, it } from "vitest";
import { createMockClient } from "../src/ai/client";
import { EXAM_PREP_SYSTEM, startExamPrep } from "../src/ai/examPrep";

describe("exam prep", () => {
  it("keeps the worst-days rule in the system prompt", () => {
    expect(EXAM_PREP_SYSTEM).toContain("Describe your worst days, not your best days.");
    expect(EXAM_PREP_SYSTEM).not.toContain("worst days as well as");
  });

  it("refuses to start without a claim analysis", async () => {
    const client = createMockClient("questions");
    await expect(startExamPrep(client, "k", "")).rejects.toThrow(/claim analysis/);
    expect(client.log).toHaveLength(0);
  });

  it("sends the claim analysis through the mocked client only", async () => {
    const client = createMockClient("Ask about flare-ups, then stop.");
    const text = await startExamPrep(client, "k", "Knee strain documented on 2019-04-02.");
    expect(text).toContain("flare-ups");
    expect(client.log[0].url).toBe("https://api.anthropic.com/v1/messages");
    expect(JSON.stringify(client.log[0].body)).toContain("Knee strain documented");
    expect((client.log[0].body as { system: string }).system).toContain("worst days, not your best days");
  });
});
