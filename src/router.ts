import type { Provider, Model } from "./providers.js";

// The routing decision — transparent and auditable. It reads ONLY the public numbers in providers.ts;
// there is no hidden weighting and no preferred provider. A caller can reproduce every decision locally.
//
// `model` in the request is either an explicit model id (→ route to the cheapest provider offering it) or
// an `auto[:strategy]` class where strategy ∈ balanced (default) | cheapest | best. "fastest" is reserved
// for once we log real latency (self-reported latency would not be neutral).

export type Strategy = "balanced" | "cheapest" | "best";
export interface Candidate {
  provider: Provider;
  model: Model;
}

function avgCost(m: Model): number {
  return (m.costIn + m.costOut) / 2;
}

function score(c: Candidate, strat: Strategy): number {
  const cost = avgCost(c.model);
  if (strat === "cheapest") return -cost;
  if (strat === "best") return c.model.quality;
  return c.model.quality / (cost + 0.01); // balanced = quality per dollar
}

export interface Decision {
  candidate: Candidate;
  strategy: Strategy;
  /** Every candidate considered, scored — returned so the caller can audit the choice. */
  considered: { id: string; provider: string; score: number }[];
}

export function route(requested: string, cands: Candidate[]): Decision | null {
  if (!cands.length) return null;
  const isAuto = requested === "auto" || requested.startsWith("auto:");
  const strat: Strategy = isAuto ? ((requested.split(":")[1] as Strategy) || "balanced") : "cheapest";
  const pool = isAuto ? cands : cands.filter((c) => c.model.id === requested);
  if (!pool.length) return null; // an explicit model no supplied provider offers
  let best = pool[0];
  for (const c of pool) if (score(c, strat) > score(best, strat)) best = c;
  const considered = pool.map((c) => ({
    id: c.model.id,
    provider: c.provider.id,
    score: Number(score(c, strat).toFixed(4)),
  }));
  return { candidate: best, strategy: strat, considered };
}
