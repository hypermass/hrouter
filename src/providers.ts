// The public provider list — the neutral core's registry of OpenAI-compatible endpoints. Anyone can read
// it, PR to it, or fork it. Costs are USD per 1M tokens (in/out); quality is a 0-100 public estimate; the
// caller brings their own key per provider (BYOK), so hRouter never holds keys and never takes a cut.
//
// This is intentionally a plain, auditable data file — neutrality you can read. No hidden weighting, no
// "preferred" provider. The routing policy (router.ts) operates only on these public numbers.

export interface Model {
  /** The id a caller can request explicitly (or reach via an `auto:*` class). */
  id: string;
  /** The provider's own model name to send upstream. */
  upstream: string;
  costIn: number; // $ / 1M input tokens
  costOut: number; // $ / 1M output tokens
  quality: number; // 0-100, public estimate
  ctx: number; // context window
}

export interface Provider {
  id: string;
  /** OpenAI-compatible base URL — we POST {base}/chat/completions unchanged. */
  base: string;
  /** Header name the caller uses to supply THEIR key for this provider: x-hrouter-key-<id>. */
  models: Model[];
}

// A starter set of real OpenAI-compatible providers. Extend via PR — that's the network effect.
export const PROVIDERS: Provider[] = [
  {
    id: "openai",
    base: "https://api.openai.com/v1",
    models: [
      { id: "gpt-6-luna", upstream: "gpt-6-luna", costIn: 0.1, costOut: 0.5, quality: 88, ctx: 1050000 },
    ],
  },
  {
    id: "together",
    base: "https://api.together.xyz/v1",
    models: [
      { id: "llama-3.3-70b", upstream: "meta-llama/Llama-3.3-70B-Instruct-Turbo", costIn: 0.88, costOut: 0.88, quality: 80, ctx: 128000 },
      { id: "qwen-2.5-72b", upstream: "Qwen/Qwen2.5-72B-Instruct-Turbo", costIn: 1.2, costOut: 1.2, quality: 79, ctx: 32000 },
    ],
  },
  {
    id: "fireworks",
    base: "https://api.fireworks.ai/inference/v1",
    models: [
      { id: "llama-3.1-405b", upstream: "accounts/fireworks/models/llama-v3p1-405b-instruct", costIn: 3, costOut: 3, quality: 84, ctx: 128000 },
    ],
  },
  {
    id: "groq",
    base: "https://api.groq.com/openai/v1",
    models: [
      { id: "llama-3.3-70b", upstream: "llama-3.3-70b-versatile", costIn: 0.59, costOut: 0.79, quality: 80, ctx: 128000 },
    ],
  },
  {
    id: "deepinfra",
    base: "https://api.deepinfra.com/v1/openai",
    models: [
      { id: "llama-3.3-70b", upstream: "meta-llama/Llama-3.3-70B-Instruct", costIn: 0.23, costOut: 0.4, quality: 80, ctx: 128000 },
    ],
  },
  {
    id: "cheaper-inference",
    base: "https://api.cheaperinference.com/v1",
    // Standard prices through 272k input tokens, same quality estimate as OpenAI's entry.
    // https://api.cheaperinference.com/public/models/gpt-6-luna (2027-01-01)
    models: [
      { id: "cheaper-inference/gpt-6-luna", upstream: "gpt-6-luna", costIn: 0.07, costOut: 0.35, quality: 88, ctx: 1050000 },
    ],
  },
];

/** All (provider, model) pairs the caller supplied a key for. */
export function candidates(haveKeyFor: Set<string>): { provider: Provider; model: Model }[] {
  const out: { provider: Provider; model: Model }[] = [];
  for (const p of PROVIDERS) if (haveKeyFor.has(p.id)) for (const m of p.models) out.push({ provider: p, model: m });
  return out;
}
