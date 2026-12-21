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

export type AgentStreamEvent =
  | { type: "text"; text: string }
  | { type: "tool"; name: string; args: string; result: ToolResult }
  | { type: "done"; result: AgentTurnResult };

/**
 * One caller turn as a stream: appends the utterance, streams model tokens as
 * they arrive (so the voice relay can start speaking before the model
 * finishes), executes requested tools through the controlled registry, and
 * loops until the model answers in text. Tool output is fed back as tool
 * messages so the conversation stays grounded in real database results.
 * The final event carries the complete turn result.
 */
export async function* runAgentTurnStream(opts: AgentTurnOptions): AsyncGenerator<AgentStreamEvent, void, void> {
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
  let spoken = "";

  for (let round = 0; round < maxRounds; round++) {
    let content = "";
    const toolCalls: ModelToolCall[] = [];
    for await (const chunk of opts.provider.streamChat(messages, tools)) {
      if (chunk.type === "text") {
        if (!chunk.text) continue;
        content += chunk.text;
        spoken += chunk.text;
        yield { type: "text", text: chunk.text };
      } else if (chunk.type === "tool_call") {
        toolCalls.push(chunk.call);
      }
    }

    if (toolCalls.length === 0) {
      const final = content.trim();
      history.push({ role: "assistant", content: final });
      yield { type: "done", result: { reply: spoken.trim() || final, history, toolCalls: executed } };
      return;
    }

    // Keep the tool exchange in the returned history: the next caller turn
    // (confirmation, correction, follow-up) needs the draftId and tool output
    // to stay grounded, for LLM and rule-based providers alike.
    const assistantMessage: ModelMessage = { role: "assistant", content: content.trim(), toolCalls };
    messages.push(assistantMessage);
    history.push(assistantMessage);
    for (const call of toolCalls) {
      const result = await opts.registry.invoke(call.name, call.arguments, opts.ctx);
      executed.push({ name: call.name, args: call.arguments, result });
      opts.onToolCall?.(call.name, call.arguments, result);
      yield { type: "tool", name: call.name, args: call.arguments, result };
      const toolMessage: ModelMessage = {
        role: "tool",
        content: JSON.stringify(result).slice(0, 6000),
        toolCallId: call.id,
        name: call.name,
      };
      messages.push(toolMessage);
      history.push(toolMessage);
    }
  }

  const fallback = "I'm sorry, I'm having trouble completing that. Could you tell me the problem and where it is once more?";
  history.push({ role: "assistant", content: fallback });
  if (!spoken.trim()) yield { type: "text", text: fallback };
  yield { type: "done", result: { reply: spoken.trim() || fallback, history, toolCalls: executed } };
}

/** Non-streaming convenience wrapper used by tests and batch callers. */
export async function runAgentTurn(opts: AgentTurnOptions): Promise<AgentTurnResult> {
  let result: AgentTurnResult | null = null;
  for await (const event of runAgentTurnStream(opts)) {
    if (event.type === "done") result = event.result;
  }
  return result ?? { reply: "", history: opts.history, toolCalls: [] };
}

/**
 * Bounds persisted history without splitting a turn: an assistant tool-call
 * message must always stay next to the tool results that follow it.
 */
export function trimHistory(history: ModelMessage[], maxMessages: number): ModelMessage[] {
  if (history.length <= maxMessages) return history;
  let start = history.length - maxMessages;
  while (start > 0 && history[start]?.role !== "user") start -= 1;
  return history.slice(start);
}
