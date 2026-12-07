import OpenAI from "openai";
import type {
  AdapterHealth,
  ModelChunk,
  ModelMessage,
  ModelProvider,
  ModelReply,
  ModelTool,
  ModelToolCall,
} from "./contracts.ts";

/** OpenAI Chat Completions adapter with streaming and tool calling. */
export interface OpenAICompatibleOptions {
  baseURL?: string;
  temperature?: number;
  maxTokens?: number;
  /** Provider-specific request fields, e.g. reasoning_effort for reasoning models. */
  extraBody?: Record<string, unknown>;
  /** Some gateways (e.g. subq) expose no model listing/retrieve endpoint. */
  supportsModelRetrieve?: boolean;
  key?: string;
}

export class OpenAIModelProvider implements ModelProvider {
  readonly key: string;
  readonly model: string;
  private client: OpenAI;
  private temperature: number;
  private supportsModelRetrieve: boolean;
  private maxTokens: number;
  private extraBody: Record<string, unknown>;

  constructor(apiKey: string, model = process.env.OPENAI_MODEL ?? "gpt-4.1-mini", options: OpenAICompatibleOptions = {}) {
    this.client = new OpenAI({ apiKey, ...(options.baseURL ? { baseURL: options.baseURL } : {}) });
    this.model = model;
    this.key = options.key ?? "openai";
    this.temperature = options.temperature ?? 0.4;
    this.supportsModelRetrieve = options.supportsModelRetrieve ?? true;
    this.maxTokens = options.maxTokens ?? 400;
    this.extraBody = options.extraBody ?? {};
  }

  private payload(messages: ModelMessage[], tools?: ModelTool[]) {
    return {
      model: this.model,
      temperature: this.temperature,
      max_tokens: this.maxTokens,
      ...this.extraBody,
      messages: messages.map((m) => {
        if (m.role === "tool") return { role: "tool" as const, content: m.content, tool_call_id: m.toolCallId ?? "" };
        if (m.role === "assistant" && m.toolCalls?.length) {
          return {
            role: "assistant" as const,
            content: m.content || null,
            tool_calls: m.toolCalls.map((c) => ({ id: c.id, type: "function" as const, function: { name: c.name, arguments: c.arguments } })),
          };
        }
        return { role: m.role as "system" | "user" | "assistant", content: m.content };
      }),
      ...(tools && tools.length
        ? {
            tools: tools.map((t) => ({
              type: "function" as const,
              function: { name: t.name, description: t.description, parameters: t.parameters },
            })),
            tool_choice: "auto" as const,
          }
        : {}),
    };
  }

  async chat(messages: ModelMessage[], tools?: ModelTool[]): Promise<ModelReply> {
    const res = await this.client.chat.completions.create(this.payload(messages, tools));
    const choice = res.choices[0];
    return {
      content: choice?.message.content ?? "",
      toolCalls: (choice?.message.tool_calls ?? [])
        .filter((c) => c.type === "function")
        .map((c) => ({ id: c.id, name: c.function.name, arguments: c.function.arguments })),
      finishReason: choice?.finish_reason ?? "stop",
    };
  }

  async *streamChat(messages: ModelMessage[], tools?: ModelTool[]): AsyncIterable<ModelChunk> {
    const stream = await this.client.chat.completions.create({ ...this.payload(messages, tools), stream: true });
    const toolAcc = new Map<number, { id: string; name: string; args: string }>();
    for await (const part of stream) {
      const delta = part.choices[0]?.delta;
      if (!delta) continue;
      if (delta.content) yield { type: "text", text: delta.content };
      for (const tc of delta.tool_calls ?? []) {
        const entry = toolAcc.get(tc.index) ?? { id: tc.id ?? "", name: "", args: "" };
        if (tc.id) entry.id = tc.id;
        if (tc.function?.name) entry.name += tc.function.name;
        if (tc.function?.arguments) entry.args += tc.function.arguments;
        toolAcc.set(tc.index, entry);
      }
    }
    for (const entry of toolAcc.values()) {
      const call: ModelToolCall = { id: entry.id, name: entry.name, arguments: entry.args };
      yield { type: "tool_call", call };
    }
    yield { type: "done", finishReason: toolAcc.size ? "tool_calls" : "stop" };
  }

  async health(): Promise<AdapterHealth> {
    const checkedAt = new Date().toISOString();
    try {
      if (this.supportsModelRetrieve) {
        await this.client.models.retrieve(this.model);
        return { healthy: true, detail: `Model ${this.model} reachable`, checkedAt };
      }
      const reply = await this.chat([{ role: "user", content: "ping" }]);
      return { healthy: true, detail: `Model ${this.model} responded (${reply.finishReason})`, checkedAt };
    } catch (err) {
      return { healthy: false, detail: `Model error: ${(err as Error).message}`, checkedAt };
    }
  }
}

export interface ScriptedTurn {
  match: RegExp;
  reply: string;
  tool?: { name: string; arguments: Record<string, unknown> };
}

/**
 * Deterministic conversational provider used when no model key is configured
 * (demo mode). It follows the same ModelProvider contract as OpenAI so the
 * voice pipeline and agent use identical code paths. It is honestly labelled
 * as a rule-based fallback, never as an LLM.
 */
export class ScriptedModelProvider implements ModelProvider {
  readonly key = "scripted";
  readonly model = "patchline-scripted-fallback";

  constructor(private readonly turns: ScriptedTurn[]) {}

  private respond(messages: ModelMessage[]): ModelReply {
    const lastUser = [...messages].reverse().find((m) => m.role === "user")?.content ?? "";
    const turn = this.turns.find((t) => t.match.test(lastUser));
    if (!turn) return { content: "", toolCalls: [], finishReason: "stop" };
    const toolCalls: ModelToolCall[] = turn.tool
      ? [{ id: `call_${Date.now()}`, name: turn.tool.name, arguments: JSON.stringify(turn.tool.arguments) }]
      : [];
    return { content: turn.reply, toolCalls, finishReason: toolCalls.length ? "tool_calls" : "stop" };
  }

  async chat(messages: ModelMessage[]): Promise<ModelReply> {
    return this.respond(messages);
  }

  async *streamChat(messages: ModelMessage[]): AsyncIterable<ModelChunk> {
    const reply = this.respond(messages);
    for (const word of reply.content.split(/(\s+)/)) {
      if (word) yield { type: "text", text: word };
    }
    for (const call of reply.toolCalls) yield { type: "tool_call", call };
    yield { type: "done", finishReason: reply.finishReason };
  }

  async health(): Promise<AdapterHealth> {
    return {
      healthy: true,
      detail: "Rule-based fallback active (no model key configured)",
      checkedAt: new Date().toISOString(),
    };
  }
}
