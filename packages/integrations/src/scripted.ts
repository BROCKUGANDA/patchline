import type {
  AdapterHealth,
  ModelChunk,
  ModelMessage,
  ModelProvider,
  ModelReply,
  ModelTool,
  ModelToolCall,
} from "./contracts.ts";

type Msg = ModelMessage;

interface ToolPayload {
  ok?: boolean;
  data?: unknown;
  spoken?: string;
  error?: string;
}

interface ToolRecord {
  index: number;
  name: string;
  result: ToolPayload;
}

const CATEGORY_RULES: { category: string; pattern: RegExp }[] = [
  { category: "WATER", pattern: /\b(water|pump|tap|pipe|leak(?:ing|s)?|well|borehole|tank|burst)\b/i },
  { category: "ELECTRICAL", pattern: /\b(power|electric(?:ity|al)?|transformer|substation|outage|wire|meter|blackout|pylon)\b/i },
  { category: "STREETLIGHTING", pattern: /\b(street\s?lights?|streetlamps?|lampposts?|lamps?|bulbs?|light(?:s)?\s+(?:is|are|out|not working|broken))\b/i },
  { category: "ROADS_DRAINAGE", pattern: /\b(pothole|drain(?:age)?|gutter|bridge|flood(?:ed|ing)?|sidewalk|pavement|culvert)\b/i },
  { category: "COMMUNITY_FACILITY", pattern: /\b(toilet|school|market|roof|window|fence|clinic|community\s+hall)\b/i },
];

const PROBLEM_RE =
  /\b(no water|not working|broken|burnt|burned|leak(?:ing|s)?|burst|blocked|blockage|overflow(?:ing)?|collapsed|damaged|missing|dark|out\b|sparking|cut off|outage|flood(?:ed|ing)?|stuck|unsafe|pothole|dirty|fault(?:y)?|failed|fire|smoke|gas)\b/i;

const EMERGENCY_RE =
  /\b(fire|smoke|electrocut\w*|live wire|explosion|gas leak|someone (?:is )?(?:hurt|trapped)|trapped|unconscious)\b/i;

const HANDOFF_RE =
  /\b(real person|human|operator|speak (?:to|with) (?:a )?(?:someone|person)|talk (?:to|with) (?:a )?(?:someone|person)|transfer me)\b/i;

const AFFIRM_RE =
  /^\s*(?:yes|yeah|yep|yup|correct|right|confirm|confirmed|sure|ok(?:ay)?|please do|go ahead|file it|submit|that'?s right|that is right|sounds good|do it)\b/i;

const DENY_RE = /^\s*(?:no|nope|not right|wrong|incorrect|change|actually|wait|hold on|don'?t)\b/i;

const CLOSING_RE = /^\s*(?:thanks|thank you|that'?s all|nothing else|no,? that'?s (?:it|all)|goodbye|bye|cheers)\b/i;

const GREETING_RE = /^\s*(?:hi|hello|hey|good (?:morning|afternoon|evening)|howdy)\b/i;

const LOCATION_PREP = /\b(?:at|near|on|by|beside|behind|outside|opposite|along|around)\s+(.+)$/i;
const GENERIC_PLACE = /^(?:the\s+)?(?:pump|tap|pipe|meter|light|lamp|bulb|road|street|hall|building|house|school|toilet|drain|wire|transformer|pole|valve|it|that|this)\b/i;
const REFERENCE_RE = /\b[A-Z]{2,}-[A-Z0-9]+-\d{3,}\b/i;

function detectCategory(text: string): string | null {
  for (const rule of CATEGORY_RULES) if (rule.pattern.test(text)) return rule.category;
  return null;
}

function isProblemStatement(text: string): boolean {
  return detectCategory(text) !== null || PROBLEM_RE.test(text);
}

function extractLocation(text: string): string | null {
  const match = LOCATION_PREP.exec(text);
  if (!match) return null;
  const raw = (match[1] ?? "").trim();
  if (!raw) return null;
  const clause = raw.split(/[.,;!?]/)[0] ?? raw;
  const cut = clause.split(/\b(?:is|are|was|were|has|have|had|keeps?|looks?|seems?)\b/i)[0] ?? clause;
  const phrase = cut.trim().split(/\s+/).slice(0, 6).join(" ");
  if (!phrase) return null;
  const bare = phrase.replace(/^(?:the|a|an)\s+/i, "");
  if (!bare) return null;
  if (!bare.includes(" ") && GENERIC_PLACE.test(bare)) return null;
  return bare;
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

function toolRecords(messages: Msg[]): ToolRecord[] {
  const out: ToolRecord[] = [];
  messages.forEach((m, index) => {
    if (m.role !== "tool") return;
    let result: ToolPayload = {};
    try {
      const parsed: unknown = JSON.parse(m.content);
      result = asRecord(parsed) as ToolPayload;
    } catch {
      result = { ok: false, error: "unreadable tool result" };
    }
    out.push({ index, name: m.name ?? "", result });
  });
  return out;
}

function lastUserIndex(messages: Msg[]): number {
  for (let i = messages.length - 1; i >= 0; i -= 1) if (messages[i]!.role === "user") return i;
  return -1;
}

function lastProblemIndex(messages: Msg[]): number {
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const m = messages[i]!;
    if (m.role === "user" && isProblemStatement(m.content)) return i;
  }
  return -1;
}

function locationReplyAfter(messages: Msg[], problemIndex: number): string | null {
  for (let i = messages.length - 1; i > problemIndex; i -= 1) {
    const m = messages[i]!;
    if (m.role !== "user") continue;
    const text = m.content.trim();
    if (text && !AFFIRM_RE.test(text) && !DENY_RE.test(text)) return text;
  }
  // The problem utterance itself may carry the location ("... at the pump").
  return null;
}

function trimSentence(text: string): string {
  return text.trim().replace(/[.!?,;\s]+$/g, "");
}

function spokenReference(reference: string): string {
  return reference.replace(/-/g, " ");
}

function reply(content: string): ModelReply {
  return { content, toolCalls: [], finishReason: "stop" };
}

let callCounter = 0;
function toolCall(name: string, args: Record<string, unknown>): ModelReply {
  callCounter += 1;
  const call: ModelToolCall = { id: `scripted_${Date.now()}_${callCounter}`, name, arguments: JSON.stringify(args) };
  return { content: "", toolCalls: [call], finishReason: "tool_calls" };
}

/**
 * Deterministic, rule-based dialogue manager used when no model API key is
 * configured and as the last-resort fallback behind FailoverModelProvider.
 * It derives conversation state from the message history (including tool
 * results) so a caller can finish the full report cycle:
 * describe problem -> location -> asset lookup -> draft -> confirm -> submit.
 * It is honestly labelled as rule-based, never as an LLM.
 */
export class ScriptedModelProvider implements ModelProvider {
  readonly key = "scripted";
  readonly model = "patchline-scripted-fallback";

  private respond(messages: Msg[]): ModelReply {
    const last = messages[messages.length - 1];
    if (!last) return reply("Hello. You can describe an infrastructure problem and I'll help record it. What would you like to report?");
    if (last.role === "tool") return this.afterTool(messages);
    if (last.role !== "user") return reply("");
    return this.afterUser(messages, last.content);
  }

  private afterUser(messages: Msg[], rawText: string): ModelReply {
    const text = rawText.trim();
    if (!text) return reply("Sorry, I didn't catch that. Could you say it again?");

    if (HANDOFF_RE.test(text)) {
      return toolCall("request_human_handoff", { reason: "Caller asked for a person", urgency: "NORMAL" });
    }

    const records = toolRecords(messages);
    const draftRecord = [...records].reverse().find((r) => r.name === "create_incident_draft");
    const submitRecord = [...records].reverse().find((r) => r.name === "submit_report");
    const pendingDraft = draftRecord && (!submitRecord || submitRecord.index > draftRecord.index) ? draftRecord : null;

    if (pendingDraft) {
      const data = asRecord(pendingDraft.result.data);
      if (AFFIRM_RE.test(text)) {
        const draftId = typeof data.draftId === "string" ? data.draftId : "";
        if (draftId) {
          return toolCall("submit_report", {
            draftId,
            confirmedByCaller: true,
            smsConsent: /\b(text|sms|message)\b/i.test(text) && /\b(yes|sure|please|send)\b/i.test(text),
          });
        }
      }
      if (DENY_RE.test(text)) {
        return reply("No problem. What should I change: the problem itself, or where it is?");
      }
      // Caller added or corrected detail; rebuild the draft from what they said.
      const problemTurn = lastProblemIndex(messages);
      const previousProblem = typeof data.problem === "string" ? data.problem : "";
      const previousLocation = typeof data.locationText === "string" ? data.locationText : "";
      const assetId = typeof data.assetId === "string" ? data.assetId : null;
      const location = extractLocation(text) ?? (isProblemStatement(text) ? previousLocation : text);
      const problem = problemTurn >= 0 ? messages[problemTurn]!.content.trim() : text;
      const category = detectCategory(`${problem} ${text}`) ?? (typeof data.category === "string" ? data.category : "OTHER");
      const args: Record<string, unknown> = { category, locationText: location || previousProblem, problem: problem || previousProblem };
      if (assetId) args.assetId = assetId;
      return toolCall("create_incident_draft", args);
    }

    if (EMERGENCY_RE.test(text)) {
      return reply(
        "That sounds dangerous. Please contact your local emergency services right now. I can also record the details for the infrastructure team. Where is it - a street, landmark or facility name?",
      );
    }

    // A short reply after we asked "where is it?" answers that question even
    // if it mentions a facility name (e.g. "community hall").
    const lastUser = lastUserIndex(messages);
    const earlierProblem = lastProblemIndex(messages.slice(0, Math.max(0, lastUser)));
    const searchedAfterEarlier = records.some(
      (r) => r.index > earlierProblem && (r.name === "find_assets" || r.name === "create_incident_draft"),
    );
    const answeringLocation =
      earlierProblem >= 0 &&
      !searchedAfterEarlier &&
      !PROBLEM_RE.test(text) &&
      !AFFIRM_RE.test(text) &&
      !DENY_RE.test(text) &&
      !GREETING_RE.test(text) &&
      !CLOSING_RE.test(text);

    if (answeringLocation) {
      const problemText = messages[earlierProblem]!.content;
      const category = detectCategory(problemText);
      const args: Record<string, unknown> = { query: extractLocation(text) ?? text };
      if (category) args.category = category;
      return toolCall("find_assets", args);
    }

    if (isProblemStatement(text)) {
      const category = detectCategory(text);
      const location = extractLocation(text);
      if (!location) {
        return reply("I'm sorry to hear about that. Where is it? Tell me the street, landmark or facility name.");
      }
      const args: Record<string, unknown> = { query: location };
      if (category) args.category = category;
      return toolCall("find_assets", args);
    }

    if (/\b(reference|status|track)\b/i.test(text)) {
      const reference = REFERENCE_RE.exec(text)?.[0];
      if (reference) return toolCall("lookup_incident_status", { reference });
    }

    if (submitRecord && CLOSING_RE.test(text)) return reply("You're welcome. Thank you for calling PATCHLINE.");
    if (GREETING_RE.test(text) || CLOSING_RE.test(text)) {
      return reply("Hello. You can describe an infrastructure problem in your own words and I'll help record it. What would you like to report?");
    }
    return reply("I can help you report a problem with water, power, street lighting, a road or a drain. What would you like to report?");
  }

  private afterTool(messages: Msg[]): ModelReply {
    const records = toolRecords(messages);
    const last = records[records.length - 1];
    if (!last) return reply("I'm sorry, something went wrong. Could you tell me the problem again?");
    const data = asRecord(last.result.data);
    const problemTurn = lastProblemIndex(messages);
    const problemText = problemTurn >= 0 ? messages[problemTurn]!.content.trim() : "";

    if (last.name === "find_assets") {
      const assets = Array.isArray(data.assets) ? data.assets.map(asRecord) : [];
      const asset = assets[0];
      const category =
        (typeof asset?.category === "string" ? asset.category : null) ?? detectCategory(problemText) ?? "OTHER";
      const locationReply = locationReplyAfter(messages, problemTurn);
      const locationFromReply = locationReply ? extractLocation(locationReply) ?? locationReply : null;
      const assetName = typeof asset?.name === "string" ? asset.name : null;
      const assetLocation = typeof asset?.locationName === "string" ? asset.locationName : null;
      const locationText =
        assetName
          ? assetLocation && assetLocation.toLowerCase() !== assetName.toLowerCase()
            ? `${assetName}, ${assetLocation}`
            : assetName
          : extractLocation(problemText) ?? locationFromReply ?? problemText;
      const problem = problemText || locationReply || "Infrastructure problem reported by phone";
      const args: Record<string, unknown> = { category, locationText, problem };
      if (typeof asset?.id === "string") args.assetId = asset.id;
      return toolCall("create_incident_draft", args);
    }

    if (last.name === "create_incident_draft") {
      const draftId = typeof data.draftId === "string" ? data.draftId : null;
      if (!last.result.ok || !draftId) {
        return reply("I couldn't prepare that report. Could you describe the problem and where it is once more?");
      }
      const problem = typeof data.problem === "string" ? data.problem : problemText;
      const location = typeof data.locationText === "string" ? data.locationText : "";
      return reply(`To confirm: ${trimSentence(problem)}. Location: ${trimSentence(location)}. Shall I file that report?`);
    }

    if (last.name === "submit_report") {
      const reference = typeof data.reference === "string" ? data.reference : null;
      if (last.result.ok && reference) {
        if (data.linkedToExisting === true) {
          return reply(
            `Thank you. Your report has been added to the existing incident with reference ${spokenReference(reference)}. An operator will review it.`,
          );
        }
        return reply(
          `Thank you. Your report is filed with reference ${spokenReference(reference)}. An operator will review it before any work is assigned. Is there anything else you'd like to add?`,
        );
      }
      return reply(
        `I couldn't file the report yet: ${last.result.error ?? "the draft was not accepted"}. Could you confirm the location and the problem once more?`,
      );
    }

    if (last.name === "request_human_handoff") {
      return reply(
        last.result.ok
          ? "I've logged a handoff request. A human operator will follow up on the number you're calling from. Is there anything else I can record for them?"
          : "I couldn't log the handoff. I can still record your report, or you can call back and ask for an operator.",
      );
    }

    if (last.result.ok) return reply(last.result.spoken ?? "Done.");
    return reply(`I couldn't do that: ${last.result.error ?? "please try again"}.`);
  }

  async chat(messages: ModelMessage[], _tools?: ModelTool[]): Promise<ModelReply> {
    return this.respond(messages);
  }

  async *streamChat(messages: ModelMessage[], _tools?: ModelTool[]): AsyncIterable<ModelChunk> {
    const response = this.respond(messages);
    for (const piece of response.content.match(/\S+\s*/g) ?? []) {
      yield { type: "text", text: piece };
    }
    for (const call of response.toolCalls) yield { type: "tool_call", call };
    yield { type: "done", finishReason: response.finishReason };
  }

  async health(): Promise<AdapterHealth> {
    return {
      healthy: true,
      detail: "Rule-based fallback active (no model key configured)",
      checkedAt: new Date().toISOString(),
    };
  }
}
