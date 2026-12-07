import type { FastifyReply } from "fastify";

export interface StreamEvent {
  id: number;
  type: string;
  payload: Record<string, unknown>;
  at: string;
}

type Listener = (event: StreamEvent) => void;

/**
 * Tenant-scoped in-process event bus feeding the SSE command-centre channel.
 * Durable events also go to the event_stream table; this bus only delivers
 * them live to connected clients.
 */
export class EventBus {
  private listeners = new Map<string, Set<Listener>>();
  private recent = new Map<string, StreamEvent[]>();
  private seq = 0;

  publish(tenantId: string, type: string, payload: Record<string, unknown>): StreamEvent {
    this.seq += 1;
    const event: StreamEvent = { id: this.seq, type, payload, at: new Date().toISOString() };
    const bucket = this.recent.get(tenantId) ?? [];
    bucket.push(event);
    while (bucket.length > 200) bucket.shift();
    this.recent.set(tenantId, bucket);
    for (const listener of this.listeners.get(tenantId) ?? []) listener(event);
    return event;
  }

  subscribe(tenantId: string, listener: Listener): () => void {
    const set = this.listeners.get(tenantId) ?? new Set<Listener>();
    set.add(listener);
    this.listeners.set(tenantId, set);
    return () => {
      set.delete(listener);
      if (!set.size) this.listeners.delete(tenantId);
    };
  }

  replaySince(tenantId: string, lastId: number): StreamEvent[] {
    return (this.recent.get(tenantId) ?? []).filter((e) => e.id > lastId);
  }
}

export function writeSse(reply: FastifyReply, event: StreamEvent | { type: string; payload: unknown; id?: number }): void {
  const id = "id" in event && event.id ? `id: ${event.id}\n` : "";
  reply.raw.write(`${id}event: ${event.type}\ndata: ${JSON.stringify(event.payload)}\n\n`);
}
