import { randomBytes } from "node:crypto";
import type { AdapterHealth, WorkOrderAdapter, WorkOrderInput, WorkOrderResult } from "./contracts.ts";

/**
 * Clearly labelled demonstration adapter. It never contacts a real crew and
 * every reference it returns is prefixed DEMO so the UI can distinguish it
 * from a genuine external work order.
 */
export class DemoWorkOrderAdapter implements WorkOrderAdapter {
  readonly key = "demo-work-order";
  readonly label = "Demonstration work-order adapter";
  readonly simulated = true;
  private orders = new Map<string, WorkOrderResult>();

  async health(): Promise<AdapterHealth> {
    return { healthy: true, detail: "Demo adapter ready (no external system)", checkedAt: new Date().toISOString() };
  }

  async createWorkOrder(input: WorkOrderInput): Promise<WorkOrderResult> {
    const externalRef = `DEMO-WO-${randomBytes(3).toString("hex").toUpperCase()}`;
    const result: WorkOrderResult = {
      externalRef,
      adapter: this.key,
      simulated: true,
      status: "OPEN",
    };
    this.orders.set(externalRef, result);
    void input;
    return result;
  }

  async getWorkOrder(externalRef: string): Promise<{ externalRef: string; status: string }> {
    const order = this.orders.get(externalRef);
    return { externalRef, status: order?.status ?? "UNKNOWN" };
  }
}

/**
 * Generic REST adapter for enterprise work-order systems. Requires baseUrl and
 * token; performs a real health probe and real POST on dispatch.
 */
export class RestWorkOrderAdapter implements WorkOrderAdapter {
  readonly key = "rest-work-order";
  readonly label = "External REST work-order system";
  readonly simulated = false;

  constructor(
    private readonly baseUrl: string,
    private readonly token: string,
    private readonly tenantKey: string,
  ) {}

  async health(): Promise<AdapterHealth> {
    const checkedAt = new Date().toISOString();
    try {
      const res = await fetch(new URL("/health", this.baseUrl), {
        headers: this.headers(),
        signal: AbortSignal.timeout(5000),
      });
      return { healthy: res.ok, detail: `HTTP ${res.status} from ${this.baseUrl}/health`, checkedAt };
    } catch (err) {
      return { healthy: false, detail: `Unreachable: ${(err as Error).message}`, checkedAt };
    }
  }

  async createWorkOrder(input: WorkOrderInput): Promise<WorkOrderResult> {
    const res = await fetch(new URL("/work-orders", this.baseUrl), {
      method: "POST",
      headers: this.headers(),
      body: JSON.stringify({ tenant: this.tenantKey, ...input }),
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) throw new Error(`Work-order provider responded ${res.status}`);
    const data = (await res.json()) as { id: string; status?: string };
    return { externalRef: data.id, adapter: this.key, simulated: false, status: data.status ?? "OPEN" };
  }

  async getWorkOrder(externalRef: string): Promise<{ externalRef: string; status: string }> {
    const res = await fetch(new URL(`/work-orders/${encodeURIComponent(externalRef)}`, this.baseUrl), {
      headers: this.headers(),
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) throw new Error(`Work-order provider responded ${res.status}`);
    const data = (await res.json()) as { id: string; status: string };
    return { externalRef: data.id, status: data.status };
  }

  private headers(): Record<string, string> {
    return { Authorization: `Bearer ${this.token}`, "Content-Type": "application/json" };
  }
}
