import type { ScriptedTurn } from "@patchline/integrations";

/**
 * Deterministic conversational script for the offline fallback provider. It
 * covers the demo call flow (water point report → confirmation → submission)
 * and safety branches. It is intentionally simple and honestly not an LLM.
 */
export const SCRIPTED_TURNS: ScriptedTurn[] = [
  {
    match: /\b(person|human|operator|speak to someone|real person)\b/i,
    reply: "Of course. I'm connecting you with a person now, and they'll have your details.",
    tool: { name: "request_human_handoff", arguments: { reason: "Caller asked for a person", urgency: "NORMAL" } },
  },
  {
    match: /\b(fire|electrocut|live wire|explosion|gas|trapped|someone is hurt|emergency)\b/i,
    reply:
      "That sounds urgent. Please contact your local emergency services immediately. I can still record the details for the infrastructure team. What is the location?",
  },
  {
    match: /\b(yes|correct|confirm|that's right|go ahead|file it|submit)\b/i,
    reply: "Thank you. Filing it now.",
  },
  {
    match: /\b(no water|pump|tap|burst|leak|water)\b/i,
    reply:
      "I'm sorry to hear that. Can you tell me which water point or area this is at? For example, the North Gate Community Hall water point.",
  },
  {
    match: /\b(north gate|community hall|water point)\b/i,
    reply:
      "Thanks. I found the North Gate Community Hall Water Point. So there's no water flowing from the pump there, is that right?",
    tool: { name: "find_assets", arguments: { query: "North Gate Community Hall water point", category: "WATER" } },
  },
  {
    match: /\b(light|street ?light|power|electric)\b/i,
    reply: "Thank you. Which street or area is the problem at, and is there any danger such as sparking or a downed wire?",
  },
  {
    match: /\b(reference|status|track|incident)\b/i,
    reply: "I can check that. Could you give me the incident reference number?",
  },
  {
    match: /\b(hello|hi|hey)\b/i,
    reply: "Hello. You can describe an infrastructure problem and I'll help record it. What would you like to report?",
  },
];

export const SCRIPTED_GREETING =
  "Thank you for calling. I'm the PATCHLINE AI reporting assistant. You can describe an infrastructure problem in your own words, and I'll help record it and connect it to the appropriate team. You can ask for a person whenever you need one. What would you like to report?";
