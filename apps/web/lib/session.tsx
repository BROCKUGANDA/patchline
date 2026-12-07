"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { api, API_URL } from "./api";
import type { Me, StreamEvent } from "./domain";

interface SessionState {
  me: Me | null;
  loading: boolean;
  refresh: () => Promise<void>;
  logout: () => Promise<void>;
}

const SessionContext = createContext<SessionState | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<Me | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    try {
      const res = await api<{ user: Me }>("/api/auth/me");
      setMe(res.user);
    } catch {
      setMe(null);
    } finally {
      setLoading(false);
    }
  }, []);

  const logout = useCallback(async () => {
    await api("/api/auth/logout", { method: "POST" }).catch(() => undefined);
    setMe(null);
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return <SessionContext.Provider value={{ me, loading, refresh, logout }}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionState {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error("useSession outside SessionProvider");
  return ctx;
}

/**
 * Live tenant event stream via SSE. Reconnects with backoff and exposes a
 * connection state so the UI can distinguish pending from confirmed data.
 */
export function useEventStream(onEvent: (event: StreamEvent) => void): { connected: boolean; reconnecting: boolean } {
  const [connected, setConnected] = useState(false);
  const [reconnecting, setReconnecting] = useState(false);
  const handler = useRef(onEvent);
  handler.current = onEvent;

  useEffect(() => {
    let source: EventSource | null = null;
    let retry = 0;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const connect = () => {
      if (cancelled) return;
      source = new EventSource(`${API_URL}/api/events`, { withCredentials: true });
      source.onopen = () => {
        retry = 0;
        setConnected(true);
        setReconnecting(false);
      };
      source.onerror = () => {
        setConnected(false);
        setReconnecting(true);
        source?.close();
        retry += 1;
        timer = setTimeout(connect, Math.min(15000, 1000 * 2 ** retry));
      };
      const names = ["incident.created", "incident.status", "incident.verified", "incident.evidence", "call.started", "call.ended", "call.transcript", "call.tool", "call.handoff", "call.incoming", "call.simulated", "dispatch.proposed", "dispatch.approved", "dispatch.rejected", "notification.updated", "asset.created", "demo.reset", "demo.seeded"];
      for (const name of names) {
        source.addEventListener(name, (ev) => {
          try {
            const payload: unknown = JSON.parse((ev as MessageEvent).data);
            handler.current({ id: 0, type: name, payload: (payload ?? {}) as Record<string, unknown>, at: new Date().toISOString() });
          } catch {
            /* ignore malformed event */
          }
        });
      }
    };

    connect();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
      source?.close();
    };
  }, []);

  return { connected, reconnecting };
}
