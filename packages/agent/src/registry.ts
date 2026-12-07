import type { ModelTool } from "@patchline/integrations";

export interface ToolContext {
  tenantId: string;
  callId: string | null;
  callSid: string | null;
  callerPhone: string | null;
  sessionId: string;
}

export interface ToolResult {
  ok: boolean;
  data?: unknown;
  spoken?: string;
  error?: string;
}

export type ToolHandler = (args: Record<string, unknown>, ctx: ToolContext) => Promise<ToolResult>;

export interface RegisteredTool {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
  handler: ToolHandler;
  /** Tools that mutate external state require caller confirmation in the prompt. */
  mutating?: boolean;
}

/** Enum-like argument keys: models often send "water" or "High"; normalise to the canonical form. */
const ENUM_KEYS = new Set(["category", "severity", "severityHint", "kind", "urgency", "source", "status", "outcome"]);

function normaliseArgs(args: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = { ...args };
  for (const key of ENUM_KEYS) {
    const value = out[key];
    if (typeof value === "string") out[key] = value.trim().toUpperCase().replace(/[\s-]+/g, "_");
  }
  return out;
}

export class ToolRegistry {
  private tools = new Map<string, RegisteredTool>();

  register(tool: RegisteredTool): this {
    this.tools.set(tool.name, tool);
    return this;
  }

  get(name: string): RegisteredTool | undefined {
    return this.tools.get(name);
  }

  names(): string[] {
    return [...this.tools.keys()];
  }

  definitions(): ModelTool[] {
    return [...this.tools.values()].map((t) => ({
      name: t.name,
      description: t.description,
      parameters: t.parameters,
    }));
  }

  async invoke(
    name: string,
    rawArgs: string,
    ctx: ToolContext,
  ): Promise<ToolResult> {
    const tool = this.tools.get(name);
    if (!tool) return { ok: false, error: `Unknown tool: ${name}` };
    let args: unknown;
    try {
      args = JSON.parse(rawArgs || "{}");
    } catch {
      return { ok: false, error: "Malformed tool arguments (invalid JSON)" };
    }
    if (typeof args !== "object" || args === null || Array.isArray(args)) {
      return { ok: false, error: "Tool arguments must be an object" };
    }
    try {
      return await tool.handler(normaliseArgs(args as Record<string, unknown>), ctx);
    } catch (err) {
      return { ok: false, error: (err as Error).message };
    }
  }
}
