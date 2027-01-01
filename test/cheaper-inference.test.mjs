// Run with node --import tsx --test test/cheaper-inference.test.mjs
import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import { devNull } from "node:os";
import test from "node:test";
import express from "express";
import { HRouter } from "../sdk/index.ts";

test("Cheaper Inference requires its own key and preserves explicit OpenAI routing", async (t) => {
  // Exercise the real Express routes on loopback with only the upstream fetch mocked.
  process.env.HROUTER_LOG = devNull;
  let server;
  t.mock.method(express.application, "listen", function () { server = createServer(this); });
  await import("../src/server.ts");
  await once(server.listen(0, "127.0.0.1"), "listening");
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}/v1`;
  const local = globalThis.fetch;
  const requests = [];
  const upstream = t.mock.method(globalThis, "fetch", async (url, options) => {
    requests.push({ url, ...options, body: JSON.parse(options.body) });
    return Response.json({ choices: [] });
  });

  const id = "cheaper-inference/gpt-6-luna";
  const messages = [{ role: "user", content: "hello" }];
  const openai = { "x-hrouter-key-openai": "direct" };
  const ci = { "x-hrouter-key-cheaper-inference": "separate" };
  const both = { ...ci, ...openai, authorization: "Bearer ignored" };
  const chat = (model, headers) => local(`${base}/chat/completions`, {
    method: "POST", headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify({ model, messages }),
  });

  assert.equal((await chat(id, openai)).status, 400);
  assert.equal((await chat("gpt-6-luna", ci)).status, 400);
  assert.equal((await chat(id, { "x-hrouter-key-cheaper-inference": " " })).status, 400);
  assert.equal(requests.length, 0);
  assert.equal((await chat("auto", openai)).headers.get("x-hrouter-provider"), "openai");
  assert.equal((await chat("gpt-6-luna", both)).headers.get("x-hrouter-provider"), "openai");
  assert.equal(requests[1].headers.authorization, "Bearer direct");
  assert.equal(requests[1].headers["x-ci-model-lock"], undefined);
  assert.equal(requests[1].redirect, "follow");

  const reply = await chat(id, both);
  assert.equal(reply.headers.get("x-hrouter-model"), id);
  assert.deepEqual(await reply.json(), { choices: [] });
  assert.deepEqual(requests[2], {
    url: "https://api.cheaperinference.com/v1/chat/completions",
    method: "POST", redirect: "error",
    headers: { "content-type": "application/json", authorization: "Bearer separate", "x-ci-model-lock": "1" },
    body: { model: "gpt-6-luna", messages },
  });

  upstream.mock.mockImplementation(async () => new Response("separate", { status: 429 }));
  const failed = await chat("auto:cheapest", both);
  assert.equal(failed.headers.get("x-hrouter-provider"), "cheaper-inference");
  assert.equal(failed.status, 429);
  assert.doesNotMatch(await failed.text(), /separate/);
  assert.equal(upstream.mock.callCount(), 4);
});

test("SDK refuses redirects when sending a Cheaper Inference key", async (t) => {
  const send = t.mock.method(globalThis, "fetch", async () => Response.json({}));
  const chat = (keys) => new HRouter({ baseURL: "https://router.invalid", keys }).chat({ messages: [] });
  await chat({ openai: "direct" });
  await chat({ "Cheaper-Inference": "separate", openai: "direct" });
  assert.equal(send.mock.calls[0].arguments[1].redirect, "follow");
  assert.equal(send.mock.calls[1].arguments[1].redirect, "error");
});
