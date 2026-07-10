# hRouter

**A credibly-neutral, OpenAI-compatible model router. BYOK, no cut.**

Send a request; get the answer from whatever model wins on cost, quality, and latency. hRouter takes **no cut** — not as a promise, as an architecture: you bring your own provider keys, so the router is never in the payment path and *structurally cannot* tax your inference.

- **Neutral core, free forever.** The routing protocol, the SDK, and the public provider list are open (MIT). No account, no key gate — calls are anonymous.
- **BYOK.** You pass your own provider keys. hRouter holds none, resells nothing.
- **Auditable.** The router decides only on the public numbers in [`src/providers.ts`](src/providers.ts). No hidden weighting, no preferred provider — every routing decision is reproducible locally.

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

Early prototype (v0.1). Free neutral core: router + SDK + provider list. **[Join the waitlist →](https://hrouter.dev)** for the managed layer + design-partner program.

MIT © Hypermass
