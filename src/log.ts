import { appendFileSync, readFileSync, existsSync } from "node:fs";

// Per-partner routing logs — the experiment's non-negotiable instrumentation. One JSONL line per routed
// call: who, when, what got chosen, and the self-declared prod/test env. JSONL keeps the prototype
// dependency-free and trivially queryable; it moves to Postgres/SQLite when the managed tier is real.
//
// The env flag is self-declared (x-hrouter-env); the experiment cross-checks it BEHAVIORALLY — sustained
// volume + cadence over weeks is the real "production" signal — which is exactly why we log a timestamp
// per call, not just a running count.

const LOG = process.env.HROUTER_LOG ?? "./routing-logs.jsonl";

export interface RouteLog {
  ts: string; // ISO
  partner: string; // x-hrouter-partner, or "anon"
  env: string; // "production" | "test" (self-declared)
  requested: string; // the model/class the caller asked for
  provider: string; // chosen provider id
  model: string; // chosen model id
  latencyMs: number;
  estCostUsd: number | null; // est. spend for this call from the public price list (null if no usage returned)
  ok: boolean; // upstream 2xx
}

export function logRoute(r: RouteLog): void {
  try {
    appendFileSync(LOG, JSON.stringify(r) + "\n");
  } catch (e) {
    console.error("[log] append failed", e);
  }
}

/** Per-partner rollup for the experiment read: call counts (total + by env), first/last seen, provider mix. */
export function partnerMetrics(): Record<string, unknown>[] {
  if (!existsSync(LOG)) return [];
  const rows = readFileSync(LOG, "utf8")
    .split("\n")
    .filter(Boolean)
    .map((l) => JSON.parse(l) as RouteLog);
  const byPartner = new Map<string, RouteLog[]>();
  for (const r of rows) (byPartner.get(r.partner) ?? byPartner.set(r.partner, []).get(r.partner)!).push(r);
  return [...byPartner.entries()].map(([partner, rs]) => {
    const prod = rs.filter((r) => r.env === "production");
    const provMix: Record<string, number> = {};
    for (const r of rs) provMix[r.provider] = (provMix[r.provider] ?? 0) + 1;
    const lat = rs.map((r) => r.latencyMs).filter((n) => n > 0);
    const spend = rs.reduce((s, r) => s + (r.estCostUsd ?? 0), 0);
    return {
      partner,
      calls: rs.length,
      production_calls: prod.length,
      test_calls: rs.length - prod.length,
      first_seen: rs[0]?.ts,
      last_seen: rs[rs.length - 1]?.ts,
      provider_mix: provMix,
      avg_latency_ms: lat.length ? Math.round(lat.reduce((a, b) => a + b, 0) / lat.length) : null,
      est_spend_usd: Number(spend.toFixed(4)), // for the "routing pays for itself" read (feasibility)
    };
  });
}
