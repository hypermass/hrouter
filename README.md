# hRouter

**The independent routing layer for the agent web. Neutral by design, owned by no operator.**

Send a request; get the answer from whatever model wins on cost, latency, and quality — and see exactly why it chose. hRouter is independent and auditable: not owned by a model provider or a for-profit operator with a stake in which model you use, so there's no hidden incentive in which model wins.

- **Transparent.** The router decides only on the public numbers in [`src/providers.ts`](src/providers.ts) — no hidden weighting, no preferred provider. Every decision is inspectable and reproducible locally.
- **Independent.** Owned by no model provider and no for-profit operator. No house favorite.
- **Owned by no operator.** Credibly neutral by structure, not by promise — free core (MIT), community-governed, uncapturable. No account, no key gate; calls are anonymous.

Open core, BYOK, self-hostable — and the router is never in your payment path (it holds no keys and resells nothing).

> The paid managed layer (hosted SLA endpoint, spend analytics, enterprise key management, private provider pools) monetizes *convenience, scale, and trust* — never the routing. **The neutral core stays uncapturable.**

## Use it

Point any OpenAI-compatible client at the router and pass your provider key(s):

```bash
curl $HROUTER/v1/chat/completions \
  -H "content-type: application/json" \
  -H "x-hrouter-key-openai: $OPENAI_KEY" \
  -H "x-hrouter-key-groq: $GROQ_KEY" \
  -d '{ "model": "auto:balanced", "messages": [{"role":"user","content":"hi"}] }'
```

- `model`: an explicit id (e.g. `gpt-4o-mini`) **or** `auto[:balanced|cheapest|best]`.
- `x-hrouter-key-<provider>`: your key for each provider you want in the pool (BYOK). See providers below.
- The response carries `x-hrouter-provider` / `x-hrouter-model` / `x-hrouter-strategy` so you can see exactly what was chosen.

### Routing

Transparent, on public numbers only:
- **cheapest** — lowest blended token cost.
- **best** — highest public quality estimate.
- **balanced** (default) — quality per dollar.

`GET /v1/models` returns the routable models with their cost/quality/context — the exact inputs to every decision.

## Providers

A starter set of OpenAI-compatible providers (OpenAI, Together, Fireworks, Groq, DeepInfra). **Adding a provider is a PR** to `src/providers.ts` — that's the network effect: more providers → better routing → more callers → more providers.

## Run locally

```bash
npm install && npm run dev   # :8080
```

## Status

Early prototype (v0.1). Free neutral core: router + SDK + provider list. **[Join the waitlist →](https://hypermass.ai)** for the managed layer + design-partner program.

MIT © Hypermass
