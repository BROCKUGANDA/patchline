import type { ModelProvider, NotificationProvider, WorkOrderAdapter } from "@patchline/integrations";
import {
  DemoWorkOrderAdapter,
  OpenAIModelProvider,
  RestWorkOrderAdapter,
  SandboxSmsProvider,
  ScriptedModelProvider,
  TwilioSmsProvider,
} from "@patchline/integrations";
import { config } from "./config.ts";
import { SCRIPTED_TURNS } from "./scripted-turns.ts";
import { FailoverModelProvider } from "./failover.ts";

let cachedModel: ModelProvider | null = null;
let cachedSms: NotificationProvider | null = null;
let cachedAdapter: WorkOrderAdapter | null = null;

/**
 * Provider priority: subq (OpenAI-compatible, verified tool calling) → OpenAI →
 * rule-based fallback. Each step only engages when the previous one errors, so
 * the fallback is always labelled in the integrations screen.
 */
export function getModelProvider(): ModelProvider {
  if (cachedModel) return cachedModel;
  const cfg = config();
  let provider: ModelProvider = new ScriptedModelProvider(SCRIPTED_TURNS);
  if (cfg.openai.apiKey) provider = new FailoverModelProvider(new OpenAIModelProvider(cfg.openai.apiKey, cfg.openai.model, { baseURL: cfg.openai.baseUrl ?? undefined }), provider);
  if (cfg.subq.apiKey) provider = new FailoverModelProvider(new OpenAIModelProvider(cfg.subq.apiKey, cfg.subq.model, { baseURL: cfg.subq.baseUrl, temperature: 1, maxTokens: 700, extraBody: { reasoning_effort: "low" }, supportsModelRetrieve: false, key: "subq" }), provider);
  cachedModel = provider;
  return cachedModel;
}

export function getSmsProvider(): NotificationProvider {
  if (cachedSms) return cachedSms;
  const cfg = config();
  cachedSms =
    cfg.twilio.accountSid && cfg.twilio.authToken && cfg.twilio.messagingNumber
      ? new TwilioSmsProvider(
          cfg.twilio.accountSid,
          cfg.twilio.authToken,
          cfg.twilio.messagingNumber,
          `${cfg.apiBaseUrl.replace(/\/$/, "")}/webhooks/twilio/message-status`,
        )
      : new SandboxSmsProvider();
  return cachedSms;
}

export function workOrderAdapter(): WorkOrderAdapter {
  if (cachedAdapter) return cachedAdapter;
  const cfg = config();
  cachedAdapter = cfg.workOrderRest
    ? new RestWorkOrderAdapter(cfg.workOrderRest.baseUrl!, cfg.workOrderRest.token!, cfg.workOrderRest.tenantKey)
    : new DemoWorkOrderAdapter();
  return cachedAdapter;
}

/** Test hook: drop cached providers so env changes take effect. */
export function resetProviders(): void {
  cachedModel = null;
  cachedSms = null;
  cachedAdapter = null;
}
