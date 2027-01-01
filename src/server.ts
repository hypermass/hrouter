import express from "express";
import { appendFileSync } from "node:fs";
import { PROVIDERS, candidates } from "./providers.js";
import { route } from "./router.js";
import { logRoute, partnerMetrics } from "./log.js";

// hRouter — a credibly-neutral, OpenAI-compatible model router. Point any OpenAI client at this base URL.
// BYOK: you pass your OWN provider keys (header `x-hrouter-key-<provider>: <key>`), so the router is never
// in the payment path — it structurally cannot take a cut. It picks the best (provider, model) on the
// PUBLIC cost/quality numbers (providers.ts), forwards your request unchanged, and hands back the answer.
//
// Free neutral core. No account, no key gate: calls are anonymous. `x-hrouter-partner` is optional and only
// tags the routing logs for a design-partner test.

const app = express();
app.use(express.json({ limit: "8mb" }));

app.get("/health", (_req, res) => res.json({ ok: true, providers: PROVIDERS.length }));

// The public model list — what's routable, and the exact numbers the router decides on. Neutrality you can read.
app.get("/v1/models", (_req, res) => {
  const data = PROVIDERS.flatMap((p) =>
    p.models.map((m) => ({
      id: m.id,
      provider: p.id,
      cost_in_per_mtok: m.costIn,
      cost_out_per_mtok: m.costOut,
      quality: m.quality,
      context: m.ctx,
    })),
  );
  res.json({ object: "list", data });
});

// OpenAI-compatible chat completions. `model` = an explicit id, or `auto[:balanced|cheapest|best]`.
app.post("/v1/chat/completions", async (req, res) => {
  const t0 = Date.now();
  const requested = String(req.body?.model ?? "auto");
  const partner = String(req.headers["x-hrouter-partner"] ?? "anon");
  const env = String(req.headers["x-hrouter-env"] ?? "test");

  // BYOK — collect the provider keys the caller supplied (x-hrouter-key-<provider>).
  const keys = new Map<string, string>();
  for (const [h, v] of Object.entries(req.headers)) {
    if (h === "x-hrouter-key-cheaper-inference" && (typeof v !== "string" || !/^[^,\s]+$/.test(v)))
      return res.status(400).json({ error: { message: "Supply one nonempty Cheaper Inference key.", type: "invalid_key" } });
    if (h.startsWith("x-hrouter-key-") && typeof v === "string") keys.set(h.slice("x-hrouter-key-".length), v);
  }
  if (!keys.size)
    return res.status(400).json({
      error: {
        message:
          "No provider keys. BYOK: pass your own key(s) as x-hrouter-key-<provider> (e.g. x-hrouter-key-openai). See GET /v1/models for provider ids.",
        type: "no_keys",
      },
    });

  const decision = route(requested, candidates(new Set(keys.keys())));
  if (!decision)
    return res.status(400).json({
      error: { message: `No routable model for "${requested}" among your keyed providers (${[...keys.keys()].join(", ")}).`, type: "no_route" },
    });

  const { provider, model } = decision.candidate;
  const isCheaperInference = provider.id === "cheaper-inference";
  try {
    const headers: Record<string, string> = { "content-type": "application/json", authorization: `Bearer ${keys.get(provider.id)}` };
    if (isCheaperInference) headers["x-ci-model-lock"] = "1";
    const upstream = await fetch(`${provider.base}/chat/completions`, {
      method: "POST",
      headers,
      redirect: isCheaperInference ? "error" : "follow",
      body: JSON.stringify({ ...req.body, model: model.upstream }),
    });
    // Transparency: tell the caller exactly what was chosen and why (auditable header).
    res.setHeader("x-hrouter-provider", provider.id);
    res.setHeader("x-hrouter-model", model.id);
    res.setHeader("x-hrouter-strategy", decision.strategy);
    res.status(upstream.status);
    if (isCheaperInference && !upstream.ok) {
      await upstream.body?.cancel();
      logRoute({ ts: new Date().toISOString(), partner, env, requested, provider: provider.id, model: model.id, latencyMs: Date.now() - t0, estCostUsd: null, ok: false });
      return res.json({ error: { message: "Cheaper Inference request failed.", type: "upstream_error" } });
    }
    // Pipe the body through unchanged — works for streaming and non-streaming responses alike.
    const ct = upstream.headers.get("content-type");
    if (ct) res.setHeader("content-type", ct);
    const buf = Buffer.from(await upstream.arrayBuffer());
    // est. cost for the feasibility read (does routing beat calling-direct) — response usage × public price.
    let estCostUsd: number | null = null;
    try {
      const u = JSON.parse(buf.toString())?.usage;
      if (u) estCostUsd = ((u.prompt_tokens ?? 0) / 1e6) * model.costIn + ((u.completion_tokens ?? 0) / 1e6) * model.costOut;
    } catch {
      /* streaming / non-JSON body — no usage to price */
    }
    // NOTE: we log routing metadata only — NEVER the caller's provider keys (they live in memory for the one
    // forward, are never persisted or logged). Key security stays with the builder (BYOK).
    logRoute({ ts: new Date().toISOString(), partner, env, requested, provider: provider.id, model: model.id, latencyMs: Date.now() - t0, estCostUsd, ok: upstream.ok });
    res.send(buf);
  } catch (e: any) {
    logRoute({ ts: new Date().toISOString(), partner, env, requested, provider: provider.id, model: model.id, latencyMs: Date.now() - t0, estCostUsd: null, ok: false });
    const message = isCheaperInference ? "Cheaper Inference request failed." : `Upstream ${provider.id} failed: ${e?.message ?? e}`;
    res.status(502).json({ error: { message, type: "upstream_error" } });
  }
});

// Experiment read — per-partner routing rollup. (Prototype: open; gate behind an operator token before deploy.)
app.get("/_metrics", (_req, res) => res.json({ partners: partnerMetrics() }));

// Waitlist — email capture for the managed layer + design-partner program (prototype: JSONL append).
app.post("/waitlist", (req, res) => {
  const email = String(req.body?.email ?? "").trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return res.status(400).json({ error: "valid email required" });
  appendFileSync(process.env.HROUTER_WAITLIST ?? "./waitlist.jsonl", JSON.stringify({ email, ts: new Date().toISOString() }) + "\n");
  res.json({ ok: true });
});

// Static landing page (the public face + waitlist form).
app.use(express.static("web"));

const port = Number(process.env.PORT ?? 8080);
app.listen(port, () => console.log(`[hrouter] neutral router on :${port} · ${PROVIDERS.length} providers · BYOK, no cut`));
