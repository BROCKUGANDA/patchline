import { describe, expect, it } from "vitest";
import { classifySeverity, jaccard, makeReference, normaliseReference, rankCandidates, scoreCandidate, tokenise, type CandidateSignal } from "@patchline/incident-engine";

const now = new Date("2026-12-07T12:00:00Z");
const candidate = (over: Partial<CandidateSignal> = {}): CandidateSignal => ({
  id: "cand-1",
  assetId: "asset-1",
  category: "WATER",
  locationText: "North Gate Community Hall water point",
  lat: -1.2864,
  lng: 36.8172,
  createdAt: new Date(now.getTime() - 2 * 3600_000),
  status: "AWAITING_REVIEW",
  reportCount: 1,
  ...over,
});

describe("correlation scoring", () => {
  it("links a report at the same asset with matching category and proximity", () => {
    const r = scoreCandidate({ category: "WATER", assetId: "asset-1", locationText: "hall water pump", lat: -1.2865, lng: 36.8173, at: now }, candidate());
    expect(r.decision).toBe("LINKED");
    expect(r.score).toBeGreaterThanOrEqual(70);
    expect(r.reasons.some((x) => x.includes("Exact infrastructure asset match"))).toBe(true);
  });

  it("keeps similar words at a different location separate", () => {
    const r = scoreCandidate({ category: "WATER", assetId: null, locationText: "community hall water point", lat: -1.4, lng: 36.95, at: now }, candidate({ assetId: null, lat: null, lng: null }));
    expect(r.decision).not.toBe("LINKED");
  });

  it("rejects candidates older than the lookback window", () => {
    const r = scoreCandidate({ category: "WATER", assetId: "asset-1", locationText: "x", lat: null, lng: null, at: now }, candidate({ createdAt: new Date(now.getTime() - 100 * 3600_000) }));
    expect(r.score).toBe(0);
    expect(r.decision).toBe("SEPARATE");
  });

  it("penalises resolved candidates", () => {
    const active = scoreCandidate({ category: "WATER", assetId: "asset-1", locationText: "hall", lat: null, lng: null, at: now }, candidate());
    const resolved = scoreCandidate({ category: "WATER", assetId: "asset-1", locationText: "hall", lat: null, lng: null, at: now }, candidate({ status: "VERIFIED_RESOLVED" }));
    expect(resolved.score).toBeLessThan(active.score);
  });

  it("ranks and caps the candidate list", () => {
    const many = Array.from({ length: 10 }, (_, i) => candidate({ id: `c${i}`, createdAt: new Date(now.getTime() - i * 3600_000) }));
    const ranked = rankCandidates({ category: "WATER", assetId: "asset-1", locationText: "hall", lat: null, lng: null, at: now }, many);
    expect(ranked).toHaveLength(5);
    expect(ranked[0]!.score).toBeGreaterThanOrEqual(ranked[4]!.score);
  });

  it("is deterministic", () => {
    const input = { category: "WATER" as const, assetId: "asset-1", locationText: "hall", lat: null, lng: null, at: now };
    expect(scoreCandidate(input, candidate()).score).toBe(scoreCandidate(input, candidate()).score);
  });
});

describe("severity classification", () => {
  it("marks danger as critical", () => {
    expect(classifySeverity("there is a live wire sparking and fire near the transformer").severity).toBe("CRITICAL");
  });
  it("marks total outage as high", () => {
    expect(classifySeverity("no water at all, the pump is broken").severity).toBe("HIGH");
  });
  it("defaults unknown text to low with low confidence", () => {
    const r = classifySeverity("the thing looks a bit different today");
    expect(r.severity).toBe("LOW");
    expect(r.confidence).toBeLessThan(50);
  });
});

describe("text + reference helpers", () => {
  it("tokenises and stops common words", () => {
    const t = tokenise("The water pump is not working at the hall");
    expect(t.has("water")).toBe(true);
    expect(t.has("the")).toBe(false);
  });
  it("computes jaccard similarity", () => {
    expect(jaccard(new Set(["a", "b"]), new Set(["b", "c"]))).toBeCloseTo(1 / 3);
    expect(jaccard(new Set(), new Set(["b"]))).toBe(0);
  });
  it("formats and normalises references", () => {
    const ref = makeReference("PL", "DEMO", 7, new Date("2026-12-07T00:00:00Z"));
    expect(ref).toBe("PL-DEMO-2600007");
    expect(normaliseReference(" pl-demo-2600007 ")).toBe("PL-DEMO-2600007");
  });
});
