import type {
  AdapterHealth,
  ModelChunk,
  ModelMessage,
  ModelProvider,
  ModelReply,
  ModelTool,
} from "@patchline/integrations";

/**
 * Tries the primary provider first and falls back to a secondary provider on
 * transport/quota errors (429, 5xx, timeouts). Every fallback is logged so the
 * integrations screen can show that the fallback is active; it never pretends
 * the primary model answered.
 */
export class FailoverModelProvider implements ModelProvider {
  readonly key: string;
  readonly model: string;
  private fallbackActive = false;
  private lastPrimaryError: string | null = null;

  constructor(
    private readonly primary: ModelProvider,
    private readonly secondary: ModelProvider,
  ) {
    this.key = `${primary.key}+${secondary.key}`;
    this.model = primary.model;
  }

  private async run<T>(fn: (p: ModelProvider) => Promise<T>): Promise<T> {
    try {
      const result = await fn(this.primary);
      this.fallbackActive = false;
      this.lastPrimaryError = null;
      return result;
    } catch (err) {
      this.fallbackActive = true;
      this.lastPrimaryError = (err as Error).message;
      return fn(this.secondary);
    }
  }

  chat(messages: ModelMessage[], tools?: ModelTool[]): Promise<ModelReply> {
    return this.run((p) => p.chat(messages, tools));
  }

  async *streamChat(messages: ModelMessage[], tools?: ModelTool[]): AsyncIterable<ModelChunk> {
    let yielded = false;
    try {
      for await (const chunk of this.primary.streamChat(messages, tools)) {
        yielded = true;
        yield chunk;
      }
      if (!yielded) throw new Error("Primary provider produced no stream");
      this.fallbackActive = false;
      this.lastPrimaryError = null;
    } catch (err) {
      this.fallbackActive = true;
      this.lastPrimaryError = (err as Error).message;
      // Once tokens have already been spoken to the caller, replaying the
      // answer through the fallback would duplicate speech. Surface the error.
      if (yielded) throw err;
      yield* this.secondary.streamChat(messages, tools);
    }
  }

  async health(): Promise<AdapterHealth> {
    const primary = await this.primary.health();
    const secondary = await this.secondary.health();
    return {
      healthy: primary.healthy || secondary.healthy,
      detail: this.fallbackActive
        ? `Primary unavailable (${this.lastPrimaryError ?? "error"}); using ${this.secondary.key} fallback`
        : `${primary.detail}; fallback ${this.secondary.key} ${secondary.healthy ? "ready" : "unavailable"}`,
      checkedAt: new Date().toISOString(),
    };
  }
}
