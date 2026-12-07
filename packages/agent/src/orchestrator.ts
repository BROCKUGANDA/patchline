import type { ModelMessage, ModelProvider, ModelToolCall } from "@patchline/integrations";
import type { ToolContext, ToolRegistry, ToolResult } from "./registry.ts";
import { buildSystemPromptWithContext } from "./prompt.ts";

export interface AgentTurnOptions {
  provider: ModelProvider;
  registry: ToolRegistry;
  ctx: ToolContext;
  history: ModelMessage[];
  callerUtterance: string;
  tenantName: string;
  assetSummary?: string;
  maxToolRounds?: number;
  onToolCall?: (name: string, args: string, result: ToolResult) => void;
}

export interface AgentTurnResult {
  reply: string;
  history: ModelMessage[];
  toolCalls: { name: string; args: string; result: ToolResult }[];
}

/**
 * One caller turn: appends the utterance, runs the model, executes requested
 * tools through the controlled registry, and loops until the model answers in
 * text. Tool output is fed back as tool messages so the conversation stays
 * grounded in real database results.
 */
export async function runAgentTurn(opts: AgentTurnOptions): Promise<AgentTurnResult> {
  const history: ModelMessage[] = [
    ...opts.history,
    { role: "user", content: opts.callerUtterance },
  ];
  const messages: ModelMessage[] = [
    {
      role: "system",
      content: buildSystemPromptWithContext({
        tenantName: opts.tenantName,
        callerPhone: opts.ctx.callerPhone,
        ...(opts.assetSummary ? { knownAssetSummary: opts.assetSummary } : {}),
      }),
    },
    ...history,
  ];
  const tools = opts.registry.definitions();
  const executed: AgentTurnResult["toolCalls"] = [];
  const maxRounds = opts.maxToolRounds ?? 6;

  for (let round = 0; round < maxRounds; round++) {
    const reply = await opts.provider.chat(messages, tools);
    if (reply.toolCalls.length === 0) {
      const final = reply.content.trim();
      history.push({ role: "assistant", content: final });
      return { reply: final, history, toolCalls: executed };
    }
    messages.push({ role: "assistant", content: reply.content.trim(), toolCalls: reply.toolCalls });
    if (reply.content.trim()) history.push({ role: "assistant", content: reply.content.trim() });
    for (const call of reply.toolCalls) {
      const result = await opts.registry.invoke(call.name, call.arguments, opts.ctx);
      executed.push({ name: call.name, args: call.arguments, result });
      opts.onToolCall?.(call.name, call.arguments, result);
      messages.push({ role: "tool", content: JSON.stringify(result).slice(0, 6000), toolCallId: call.id, name: call.name });
    }
  }
  const fallback = "I'm sorry, I'm having trouble completing that. Let me connect you with a person who can help.";
  history.push({ role: "assistant", content: fallback });
  return { reply: fallback, history, toolCalls: executed };
}

/** Parses a streamed tool call safely; used by the relay path. */
export function safeToolCall(raw: ModelToolCall): { name: string; args: string } | null {
  try {
    JSON.parse(raw.arguments || "{}");
    return { name: raw.name, args: raw.arguments };
  } catch {
    return null;
  }
}
