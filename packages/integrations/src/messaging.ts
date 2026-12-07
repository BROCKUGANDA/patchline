import twilio from "twilio";
import type { AdapterHealth, NotificationProvider } from "./contracts.ts";

/** Twilio Messaging adapter. Requires TWILIO_ACCOUNT_SID/AUTH_TOKEN/FROM_NUMBER. */
export class TwilioSmsProvider implements NotificationProvider {
  readonly key = "twilio-sms";
  private client: twilio.Twilio;

  constructor(
    accountSid: string,
    authToken: string,
    private readonly fromNumber: string,
    private readonly statusCallbackUrl?: string,
  ) {
    this.client = twilio(accountSid, authToken);
  }

  async sendSms(to: string, body: string, idempotencyKey: string): Promise<{ providerSid: string; accepted: boolean }> {
    const msg = await this.client.messages.create({
      to,
      from: this.fromNumber,
      body,
      ...(this.statusCallbackUrl ? { statusCallback: this.statusCallbackUrl } : {}),
    });
    void idempotencyKey;
    return { providerSid: msg.sid, accepted: msg.status !== "failed" };
  }

  async health(): Promise<AdapterHealth> {
    const checkedAt = new Date().toISOString();
    try {
      const account = await this.client.api.accounts(this.client.accountSid).fetch();
      return { healthy: account.status === "active", detail: `Twilio account ${account.status}`, checkedAt };
    } catch (err) {
      return { healthy: false, detail: `Twilio error: ${(err as Error).message}`, checkedAt };
    }
  }
}

/**
 * Sandbox provider used when Twilio credentials are absent: it refuses to
 * pretend a message was sent and records the attempt as sandbox-only.
 */
export class SandboxSmsProvider implements NotificationProvider {
  readonly key = "sandbox-sms";

  async sendSms(): Promise<{ providerSid: string; accepted: boolean }> {
    return { providerSid: `SANDBOX-${Date.now()}`, accepted: false };
  }

  async health(): Promise<AdapterHealth> {
    return {
      healthy: false,
      detail: "Twilio messaging not configured (sandbox mode)",
      checkedAt: new Date().toISOString(),
    };
  }
}
