export interface AdapterHealth {
  healthy: boolean;
  detail: string;
  checkedAt: string;
}

export interface WorkOrderInput {
  tenantId: string;
  incidentReference: string;
  incidentTitle: string;
  category: string;
  location: string;
  teamName: string;
  severity: string;
}

export interface WorkOrderResult {
  externalRef: string;
  adapter: string;
  simulated: boolean;
  status: string;
}

/** Contract every work-order backend implements (demo, REST, enterprise). */
export interface WorkOrderAdapter {
  readonly key: string;
  readonly label: string;
  readonly simulated: boolean;
  health(): Promise<AdapterHealth>;
  createWorkOrder(input: WorkOrderInput): Promise<WorkOrderResult>;
  getWorkOrder(externalRef: string): Promise<{ externalRef: string; status: string }>;
}

export interface NotificationProvider {
  readonly key: string;
  sendSms(to: string, body: string, idempotencyKey: string): Promise<{ providerSid: string; accepted: boolean }>;
  health(): Promise<AdapterHealth>;
}

export interface ModelProvider {
  readonly key: string;
  readonly model: string;
  chat(messages: ModelMessage[], tools?: ModelTool[]): Promise<ModelReply>;
  streamChat(messages: ModelMessage[], tools?: ModelTool[]): AsyncIterable<ModelChunk>;
  health(): Promise<AdapterHealth>;
}

export interface ModelMessage {
  role: "system" | "user" | "assistant" | "tool";
  content: string;
  toolCallId?: string;
  name?: string;
  /** Assistant tool calls this message issued (required before tool results). */
  toolCalls?: ModelToolCall[];
}

export interface ModelTool {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}

export interface ModelToolCall {
  id: string;
  name: string;
  arguments: string;
}

export interface ModelReply {
  content: string;
  toolCalls: ModelToolCall[];
  finishReason: string;
}

export type ModelChunk =
  | { type: "text"; text: string }
  | { type: "tool_call"; call: ModelToolCall }
  | { type: "done"; finishReason: string };
