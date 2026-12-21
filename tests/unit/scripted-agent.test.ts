import { describe, expect, it } from "vitest";
import { ToolRegistry, runAgentTurn, runAgentTurnStream, type ToolContext } from "@patchline/agent";
import { ScriptedModelProvider } from "@patchline/integrations";

interface RecordedCall {
  name: string;
  args: Record<string, unknown>;
}

const CTX: ToolContext = {
  tenantId: "tenant-1",
  callId: "call-1",
  callSid: "CA-scripted",
  callerPhone: "+15550100001",
  sessionId: "CA-scripted",
};

function buildRegistry(calls: RecordedCall[], opts: { assets?: Record<string, unknown>[] } = {}) {
  const registry = new ToolRegistry();
  let draftCount = 0;
  const assets = opts.assets ?? [
    { id: "asset-1", name: "North Gate Community Hall Water Point", category: "WATER", locationName: "North Gate" },
  ];
  registry.register({
    name: "find_assets",
    description: "Find assets",
    parameters: {},
    handler: async (raw) => {
      calls.push({ name: "find_assets", args: raw });
      return { ok: true, data: { assets } };
    },
  });
  registry.register({
    name: "create_incident_draft",
    description: "Draft",
    parameters: {},
    handler: async (raw) => {
      calls.push({ name: "create_incident_draft", args: raw });
      draftCount += 1;
      return {
        ok: true,
        data: {
          draftId: `11111111-1111-4111-8111-${String(draftCount).padStart(12, "0")}`,
          category: raw.category,
          locationText: raw.locationText,
          problem: raw.problem,
        },
      };
    },
  });
  registry.register({
    name: "submit_report",
    description: "Submit",
    parameters: {},
    mutating: true,
    handler: async (raw) => {
      calls.push({ name: "submit_report", args: raw });
      return { ok: true, data: { reference: "PL-NG-2600001", linkedToExisting: false } };
    },
  });
  registry.register({
    name: "request_human_handoff",
    description: "Handoff",
    parameters: {},
    handler: async (raw) => {
      calls.push({ name: "request_human_handoff", args: raw });
      return { ok: true, data: raw };
    },
  });
  registry.register({
    name: "lookup_incident_status",
    description: "Lookup",
    parameters: {},
    handler: async (raw) => {
      calls.push({ name: "lookup_incident_status", args: raw });
      return { ok: true, data: { reference: raw.reference, status: "ASSIGNED" }, spoken: "That incident is currently assigned." };
    },
  });
  return registry;
}

async function turn(history: Parameters<typeof runAgentTurn>[0]["history"], utterance: string, calls: RecordedCall[], assets?: Record<string, unknown>[]) {
  return runAgentTurn({
    provider: new ScriptedModelProvider(),
    registry: buildRegistry(calls, assets ? { assets } : {}),
    tenantName: "Northwind Utilities",
    callerUtterance: utterance,
    history,
    ctx: CTX,
  });
}

describe("rule-based fallback provider", () => {
  it("completes describe -> lookup -> draft -> confirm -> submit across turns", async () => {
    const calls: RecordedCall[] = [];
    const first = await turn([], "There is no water coming from the pump at the North Gate community hall", calls);

    expect(calls.map((c) => c.name)).toEqual(["find_assets", "create_incident_draft"]);
    expect(calls[0]!.args).toMatchObject({ query: "North Gate community hall", category: "WATER" });
    expect(calls[1]!.args).toMatchObject({ category: "WATER", assetId: "asset-1" });
    expect(first.reply).toMatch(/shall I file that report/i);
    expect(calls.some((c) => c.name === "submit_report")).toBe(false);

    const second = await turn(first.history, "Yes, please file it", calls);
    const submit = calls.find((c) => c.name === "submit_report");
    expect(submit).toBeDefined();
    expect(submit!.args).toMatchObject({
      draftId: "11111111-1111-4111-8111-000000000001",
      confirmedByCaller: true,
      smsConsent: false,
    });
    expect(second.reply).toMatch(/filed with reference PL NG 2600001/i);
    expect(second.history.at(-1)?.role).toBe("assistant");
  });

  it("asks where the problem is, then uses the location reply on the next turn", async () => {
    const calls: RecordedCall[] = [];
    const first = await turn([], "There is no water", calls);
    expect(calls).toHaveLength(0);
    expect(first.reply).toMatch(/where is it/i);

    await turn(first.history, "at the North Gate community hall", calls);
    expect(calls[0]!.name).toBe("find_assets");
    expect(calls[0]!.args).toMatchObject({ category: "WATER" });
    expect(String(calls[0]!.args.query)).toMatch(/North Gate community hall/i);
    const draft = calls.find((c) => c.name === "create_incident_draft");
    expect(draft?.args).toMatchObject({ assetId: "asset-1" });
  });

  it("drafts an unregistered location from the caller's words instead of looping", async () => {
    const calls: RecordedCall[] = [];
    const result = await turn([], "The street light on Market road is out", calls, []);
    expect(calls.map((c) => c.name)).toEqual(["find_assets", "create_incident_draft"]);
    expect(calls[1]!.args).toMatchObject({ category: "STREETLIGHTING", locationText: "Market road" });
    expect(result.reply).toMatch(/shall I file that report/i);
  });

  it("logs a human handoff and says an operator will follow up", async () => {
    const calls: RecordedCall[] = [];
    const result = await turn([], "Can I talk to a real person please?", calls);
    expect(calls.map((c) => c.name)).toEqual(["request_human_handoff"]);
    expect(result.reply).toMatch(/human operator will follow up/i);
    expect(result.reply).not.toMatch(/connecting you/i);
  });

  it("prioritises emergency advice before recording a report", async () => {
    const calls: RecordedCall[] = [];
    const result = await turn([], "There is a fire in the meter room", calls);
    expect(calls).toHaveLength(0);
    expect(result.reply).toMatch(/emergency services/i);
  });

  it("streams tokens and emits a single done event", async () => {
    const calls: RecordedCall[] = [];
    const events = [];
    for await (const event of runAgentTurnStream({
      provider: new ScriptedModelProvider(),
      registry: buildRegistry(calls),
      tenantName: "Northwind Utilities",
      callerUtterance: "I want to speak to a human",
      history: [],
      ctx: CTX,
    })) {
      events.push(event);
    }
    const text = events.filter((e) => e.type === "text").map((e) => (e.type === "text" ? e.text : "")).join("");
    expect(text).toMatch(/human operator will follow up/i);
    expect(events.filter((e) => e.type === "done")).toHaveLength(1);
    expect(events.filter((e) => e.type === "tool").map((e) => (e.type === "tool" ? e.name : ""))).toEqual(["request_human_handoff"]);
  });
});
