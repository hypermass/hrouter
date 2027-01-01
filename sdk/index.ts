// @hypermass/hrouter — a thin, zero-dependency client for the neutral router.
// Because hRouter is OpenAI-compatible you can also just point the OpenAI SDK at the base URL; this wrapper
// only exists to make BYOK + the design-partner tags ergonomic.

export interface HRouterOptions {
  /** Your hRouter base URL, e.g. https://api.hrouter.dev */
  baseURL: string;
  /** BYOK — your own key per provider: { openai: "sk-...", groq: "gsk-..." }. The router holds none. */
  keys: Record<string, string>;
  /** Optional design-partner tag (attributes your routing logs during the program). */
  partner?: string;
  /** Self-declared environment; defaults to "production". */
  env?: "production" | "test";
}

export interface ChatParams {
  /** An explicit model id, or `auto[:balanced|cheapest|best]`. Defaults to auto:balanced. */
  model?: string;
  messages: { role: string; content: string }[];
  [k: string]: unknown;
}

export class HRouter {
  constructor(private readonly o: HRouterOptions) {}

  private headers(): Record<string, string> {
    const h: Record<string, string> = { "content-type": "application/json", "x-hrouter-env": this.o.env ?? "production" };
    for (const [provider, key] of Object.entries(this.o.keys)) h[`x-hrouter-key-${provider}`] = key;
    if (this.o.partner) h["x-hrouter-partner"] = this.o.partner;
    return h;
  }

  /** Route a chat completion. Returns the OpenAI-shaped response; the chosen provider/model are on the
   *  `x-hrouter-*` response headers if you need to audit the decision. */
  async chat(params: ChatParams): Promise<any> {
    const r = await fetch(`${this.o.baseURL}/v1/chat/completions`, {
      method: "POST",
      headers: this.headers(),
      // Custom BYOK headers can survive cross-origin redirects.
      redirect: Object.keys(this.o.keys).some((id) => id.toLowerCase() === "cheaper-inference") ? "error" : "follow",
      body: JSON.stringify({ model: "auto:balanced", ...params }),
    });
    if (!r.ok) throw new Error(`hrouter ${r.status}: ${await r.text()}`);
    return r.json();
  }

  /** The public routable-model list (with the cost/quality numbers routing decides on). */
  async models(): Promise<any> {
    const r = await fetch(`${this.o.baseURL}/v1/models`);
    return r.json();
  }
}
