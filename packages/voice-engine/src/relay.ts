export interface RelaySetup {
  type: "setup";
  sessionId: string;
  callSid: string;
  from: string;
  to: string;
  conversationRelay: {
    ttsProvider?: string;
    voice?: string;
    transcriptionProvider?: string;
    speechModel?: string;
    language: string;
    interruptSensitivity: "low" | "medium" | "high";
    welcomeGreeting?: string;
    welcomeGreetingInterruptible?: "speech" | "dtmf" | "none";
  };
}

export interface RelayInbound {
  type: "prompt" | "interrupt" | "dtmf" | "error" | "setup";
  voicePrompt?: string;
  last?: boolean;
  digit?: string;
  description?: string;
}

export interface RelayOutbound {
  type: "text" | "play" | "sendDigits" | "language" | "end";
  token?: string;
  last?: boolean;
  preemptible?: boolean;
  interruptible?: boolean;
  ttsProvider?: string;
  voice?: string;
  language?: string;
  handoffData?: string;
  reason?: string;
}

export const RELAY_WS_PATH = "/voice/relay";

/**
 * Builds the <Connect><ConversationRelay> TwiML that hands the call to the
 * relay WebSocket. `welcomeGreeting` lets Twilio speak immediately on connect.
 */
export function buildConversationRelayTwiml(options: {
  wsUrl: string;
  greeting: string;
  language?: string;
  voice?: string;
  ttsProvider?: string;
  transcriptionProvider?: string;
  interruptSensitivity?: "low" | "medium" | "high";
  dtmfDetection?: boolean;
  applicationReconnect?: boolean;
  echoPromptFiltering?: boolean;
}): string {
  const attrs = [
    `url="${escapeXml(options.wsUrl)}"`,
    `welcomeGreeting="${escapeXml(options.greeting)}"`,
    `welcomeGreetingInterruptible="speech"`,
    `language="${escapeXml(options.language ?? "en-US")}"`,
    options.voice ? `voice="${escapeXml(options.voice)}"` : "",
    options.ttsProvider ? `ttsProvider="${escapeXml(options.ttsProvider)}"` : "",
    options.transcriptionProvider ? `transcriptionProvider="${escapeXml(options.transcriptionProvider)}"` : "",
    `interruptSensitivity="${options.interruptSensitivity ?? "medium"}"`,
    // Caller speech stops TTS immediately (barge-in); DTMF is still reported
    // as events without cutting the agent off mid-sentence.
    `interruptible="speech"`,
    `dtmfDetection="${options.dtmfDetection === false ? "false" : "true"}"`,
    // Drop words from the caller transcript that match what the agent just
    // said, so speaker bleed never makes the agent interrupt itself.
    `echoPromptFiltering="${options.echoPromptFiltering === false ? "false" : "true"}"`,
    // Twilio reconnects after a dropped WebSocket and replays buffered events;
    // the voice session restores history and incident state by callSid.
    `applicationReconnect="${options.applicationReconnect === false ? "false" : "true"}"`,
    `speechTimeout="auto"`,
  ].filter(Boolean);
  return `<?xml version="1.0" encoding="UTF-8"?>\n<Response>\n  <Connect>\n    <ConversationRelay ${attrs.join(" ")} />\n  </Connect>\n</Response>`;
}

export function buildSayTwiml(text: string, opts: { hangup?: boolean; redirect?: string } = {}): string {
  const redirect = opts.redirect ? `\n  <Redirect>${escapeXml(opts.redirect)}</Redirect>` : "";
  const hangup = opts.hangup ? "\n  <Hangup/>" : "";
  return `<?xml version="1.0" encoding="UTF-8"?>\n<Response>\n  <Say voice="Polly.Amy">${escapeXml(text)}</Say>${redirect}${hangup}\n</Response>`;
}

export function buildGatherTwiml(text: string, action: string, opts: { numDigits?: number; timeout?: number } = {}): string {
  return `<?xml version="1.0" encoding="UTF-8"?>\n<Response>\n  <Gather input="speech dtmf" action="${escapeXml(action)}" method="POST" speechTimeout="auto"${opts.numDigits ? ` numDigits="${opts.numDigits}"` : ""} timeout="${opts.timeout ?? 8}">\n    <Say voice="Polly.Amy">${escapeXml(text)}</Say>\n  </Gather>\n  <Redirect method="POST">${escapeXml(action)}?timeout=1</Redirect>\n</Response>`;
}

export function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

/** Idempotency key for a relay event: call + sequence must never be processed twice. */
export function relayEventKey(callSid: string, seq: number, type: string): string {
  return `${callSid}:${seq}:${type}`;
}
