import type { Severity } from "@patchline/contracts";

export interface CandidateSignal {
  id: string;
  assetId: string | null;
  category: string;
  locationText: string;
  lat: number | null;
  lng: number | null;
  createdAt: Date;
  status: string;
  reportCount: number;
}

export interface IncomingReport {
  category: string;
  assetId: string | null;
  locationText: string;
  lat: number | null;
  lng: number | null;
  at: Date;
}

export interface CorrelationResult {
  candidateId: string;
  score: number;
  reasons: string[];
  decision: "LINKED" | "PROPOSED" | "SEPARATE";
}

export const CORRELATION_THRESHOLDS = { link: 70, propose: 45 } as const;
const LOOKBACK_HOURS = 72;
const CLOSED_STATUSES = new Set(["VERIFIED_RESOLVED", "CLOSED", "REJECTED"]);

function haversineMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

const STOP = new Set(["the", "a", "an", "is", "are", "not", "no", "from", "of", "at", "in", "on", "and", "to", "it", "has", "have", "there", "near", "by", "my"]);

export function tokenise(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, " ")
      .split(/\s+/)
      .filter((w) => w.length > 2 && !STOP.has(w)),
  );
}

export function jaccard(a: Set<string>, b: Set<string>): number {
  if (!a.size || !b.size) return 0;
  let inter = 0;
  for (const t of a) if (b.has(t)) inter += 1;
  return inter / (a.size + b.size - inter);
}

/**
 * Deterministic correlation between an incoming report and an existing
 * incident. Word similarity alone can never cross the propose threshold:
 * the score is dominated by asset identity, category and proximity.
 */
export function scoreCandidate(report: IncomingReport, candidate: CandidateSignal): CorrelationResult {
  const reasons: string[] = [];
  let score = 0;

  const ageHours = (report.at.getTime() - candidate.createdAt.getTime()) / 3_600_000;
  if (ageHours < -1 || ageHours > LOOKBACK_HOURS) {
    return { candidateId: candidate.id, score: 0, reasons: ["Outside 72h lookback window"], decision: "SEPARATE" };
  }

  if (report.assetId && candidate.assetId && report.assetId === candidate.assetId) {
    score += 55;
    reasons.push("Exact infrastructure asset match (+55)");
  }

  if (report.category === candidate.category) {
    score += 15;
    reasons.push("Same infrastructure category (+15)");
  } else {
    score -= 15;
    reasons.push("Different infrastructure category (−15)");
  }

  if (report.lat != null && report.lng != null && candidate.lat != null && candidate.lng != null) {
    const dist = haversineMeters(report.lat, report.lng, candidate.lat, candidate.lng);
    if (dist <= 75) {
      score += 25;
      reasons.push(`Coordinates within ${Math.round(dist)}m (+25)`);
    } else if (dist <= 400) {
      score += 10;
      reasons.push(`Coordinates within ${Math.round(dist)}m (+10)`);
    } else if (dist > 5000) {
      score -= 20;
      reasons.push(`Coordinates ${(dist / 1000).toFixed(1)}km apart (−20)`);
    } else {
      reasons.push(`Coordinates ${Math.round(dist)}m apart (+0)`);
    }
  }

  const locSim = jaccard(tokenise(report.locationText), tokenise(candidate.locationText));
  const locPoints = Math.round(locSim * 20);
  if (locPoints > 0) {
    score += locPoints;
    reasons.push(`Location description similarity ${(locSim * 100).toFixed(0)}% (+${locPoints})`);
  }

  if (ageHours <= 24) {
    score += 10;
    reasons.push("Reported within 24h of the incident (+10)");
  } else if (ageHours <= LOOKBACK_HOURS) {
    score += 4;
    reasons.push(`Reported ${Math.round(ageHours)}h after the incident (+4)`);
  }

  if (CLOSED_STATUSES.has(candidate.status)) {
    score -= 30;
    reasons.push("Candidate incident already resolved/rejected (−30)");
  } else {
    score += 5;
    reasons.push("Candidate incident still active (+5)");
  }

  if (candidate.reportCount > 1) {
    score += Math.min(10, candidate.reportCount * 2);
    reasons.push(`${candidate.reportCount} existing supporting reports (+${Math.min(10, candidate.reportCount * 2)})`);
  }

  score = Math.max(0, Math.min(100, score));
  const decision = score >= CORRELATION_THRESHOLDS.link ? "LINKED" : score >= CORRELATION_THRESHOLDS.propose ? "PROPOSED" : "SEPARATE";
  return { candidateId: candidate.id, score, reasons, decision };
}

export function rankCandidates(report: IncomingReport, candidates: CandidateSignal[]): CorrelationResult[] {
  return candidates
    .map((c) => scoreCandidate(report, c))
    .sort((a, b) => b.score - a.score)
    .slice(0, 5);
}

const SEVERITY_SIGNALS: { weight: number; severity: Severity; pattern: RegExp }[] = [
  { weight: 100, severity: "CRITICAL", pattern: /\b(explosion|fire|electrocut|live wire|collapse|gas leak|trapped|emergency|danger)\b/i },
  { weight: 70, severity: "HIGH", pattern: /\b(no water|burst|flood|sewage|outage|blackout|sparking|broken|blocked|overflow)\b/i },
  { weight: 40, severity: "MEDIUM", pattern: /\b(leak|flicker|damaged|crack|slow|low pressure|noise|smell)\b/i },
];

/** Deterministic severity classification from report text; AI may pre-fill but this is authoritative. */
export function classifySeverity(text: string): { severity: Severity; confidence: number; matched: string[] } {
  const matched = SEVERITY_SIGNALS.filter((s) => s.pattern.test(text));
  if (!matched.length) return { severity: "LOW", confidence: 35, matched: [] };
  const best = matched.reduce((a, b) => (b.weight > a.weight ? b : a));
  return { severity: best.severity, confidence: Math.min(95, best.weight + 10), matched: matched.map((m) => m.severity) };
}

export function makeReference(prefix: string, tenantCode: string, sequence: number, date = new Date()): string {
  const y = date.getUTCFullYear().toString().slice(2);
  return `${prefix}-${tenantCode}-${y}${String(sequence).padStart(5, "0")}`;
}

/** Normalises a reference for lookup; the API additionally requires caller verification. */
export function normaliseReference(raw: string): string {
  return raw.trim().toUpperCase().replace(/\s+/g, "");
}
