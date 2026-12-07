import type { ModelChunk } from "@patchline/integrations";

/**
 * Splits a streamed model reply into relay-safe text tokens: keeps whitespace,
 * flushes on word boundaries so Conversation Relay can start speaking early.
 */
export async function* toRelayTokens(chunks: AsyncIterable<ModelChunk>): AsyncIterable<string> {
  let pending = "";
  for await (const chunk of chunks) {
    if (chunk.type !== "text") continue;
    pending += chunk.text;
    const match = /^(.*\s)(\S*)$/s.exec(pending);
    if (match && match[1]) {
      yield match[1];
      pending = match[2] ?? "";
    }
  }
  if (pending) yield pending;
}

/**
 * Application-level silence handling: a fully silent caller may never produce
 * a speech event, so this timer fires the nudge instead.
 */
export class SilenceWatchdog {
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private readonly thresholdMs: number,
    private readonly onSilence: () => void,
  ) {}

  arm(): void {
    this.clear();
    this.timer = setTimeout(() => {
      this.timer = null;
      this.onSilence();
    }, this.thresholdMs);
  }

  clear(): void {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
  }
}

export const OPENING_GREETING =
  "Thank you for calling. I'm the PATCHLINE AI reporting assistant. You can describe an infrastructure problem in your own words, and I'll help record it and connect it to the appropriate team. You can ask for a person whenever you need one. What would you like to report?";
