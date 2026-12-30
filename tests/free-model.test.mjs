// A busy free model on OpenRouter. A fake OpenRouter stands in.
import test from "node:test";
import assert from "node:assert/strict";
import { freeModelFetch } from "../kit/js/free-model.js";

const CHAT = "https://openrouter.ai/api/v1/chat/completions";
const MODELS = { data: [
  { id: "google/gemma-4-31b-it:free", supported_parameters: ["tools"] },
  { id: "acme/talker:free", supported_parameters: [] },
  { id: "acme/paid-model", supported_parameters: ["tools"] },
  { id: "z-ai/glm-5.3:free", supported_parameters: ["tools"] },
  { id: "nvidia/nemotron-3.5-super-vl:free", supported_parameters: ["tools"] },
] };
const busy = (model) => new Response(JSON.stringify({ error: { message: "Provider returned error", code: 429, metadata: { raw: `${model} is temporarily rate-limited upstream.` } } }), { status: 429 });
/** A fake OpenRouter: answers model requests by a table of statuses, and keeps what it was sent. */
function fake(statusOf) {
  const sent = [];
  const fetch = async (url, options = {}) => {
    const address = String(url);
    if (address.endsWith("/models")) { sent.push({ address, key: options.headers?.Authorization ?? null }); return Response.json(MODELS); }
    const body = options.body ? JSON.parse(options.body) : null;
    sent.push({ address, model: body?.model, key: options.headers?.Authorization ?? null });
    const status = address === CHAT ? statusOf(body.model) : 200;
    if (status === 200) return new Response("data: [DONE]\n\n", { status: 200 });
    if (typeof status === "string") return new Response(JSON.stringify({ error: { message: `Rate limit exceeded: ${status}` } }), { status: 429 });
    return status === 429 ? busy(body.model) : new Response("{}", { status });
  };
  return { fetch, sent };
}
const ask = (fetch, model) => fetch(CHAT, { method: "POST", headers: { Authorization: "Bearer sk-or-visitor" }, body: JSON.stringify({ model, messages: [], stream: true }) });

test("a busy free model: the next free model answers, and only free models are ever asked", async () => {
  const told = [];
  const router = fake((model) => (model === "nvidia/nemotron-3.5-super-vl:free" ? 200 : 429));
  const fetch = freeModelFetch(router.fetch, (t) => told.push(t));
  // Four desks ask at the same moment, as on the page.
  const answers = await Promise.all([1, 2, 3, 4].map(() => ask(fetch, "google/gemma-4-31b-it:free")));
  assert.deepEqual(answers.map((r) => r.status), [200, 200, 200, 200]);
  const models = router.sent.filter((s) => s.address === CHAT).map((s) => s.model);
  for (const model of models) assert.match(model, /:free$/, `${model} is not a free model`);
  assert.ok(!models.includes("acme/talker:free"), "a model without tool calls was tried");
  assert.deepEqual(told, [{ from: "google/gemma-4-31b-it:free", to: "nvidia/nemotron-3.5-super-vl:free", status: 429 }]);
  for (const answer of answers) assert.equal(await answer.text(), "data: [DONE]\n\n", "an answer could not be read");
  assert.equal(router.sent.find((s) => s.address.endsWith("/models")).key, null, "the key went with the model list request");
  // Later requests go straight to the model that worked.
  const before = router.sent.length;
  assert.equal((await ask(fetch, "google/gemma-4-31b-it:free")).status, 200);
  assert.deepEqual(router.sent.slice(before).map((s) => s.model), ["nvidia/nemotron-3.5-super-vl:free"]);
  console.log(`      ${models.length} model requests for 4 questions, all to free models`);
});

test("the account's daily limit: no retry, one plain message that offers the scripted run", async () => {
  const told = [];
  const router = fake(() => "free-models-per-day. Add 10 credits to unlock 1000 free model requests per day");
  const answer = await ask(freeModelFetch(router.fetch, (t) => told.push(t)), "google/gemma-4-31b-it:free");
  assert.equal(answer.status, 429);
  assert.equal(router.sent.length, 1, "it asked again");
  const { error } = await answer.json();
  assert.match(error.message, /used its free requests for today/);
  assert.match(error.message, /Try the demo, no key/);
  assert.equal(told.length, 1);
});

test("every free model busy: at most four requests, then one plain message", async () => {
  const router = fake(() => 429);
  const answer = await ask(freeModelFetch(router.fetch), "google/gemma-4-31b-it:free");
  assert.equal(answer.status, 429);
  assert.ok(router.sent.filter((s) => s.address === CHAT).length <= 4);
  assert.match((await answer.json()).error.message, /busy right now/);
});

test("it leaves everything else alone: paid models, other providers, wrong keys", async () => {
  const router = fake((model) => (model === "acme/paid-model" ? 429 : model === "google/gemma-4-31b-it:free" ? 401 : 200));
  const fetch = freeModelFetch(router.fetch);
  assert.equal((await ask(fetch, "acme/paid-model")).status, 429);
  assert.equal((await ask(fetch, "google/gemma-4-31b-it:free")).status, 401);
  assert.equal((await fetch("https://api.otari.ai/api/v1/chat/completions", { method: "POST", body: JSON.stringify({ model: "x:free" }) })).status, 200);
  assert.deepEqual(router.sent.map((s) => s.model), ["acme/paid-model", "google/gemma-4-31b-it:free", "x:free"]);
});

test("real errors are not dressed up as 'busy', and every caller can read its own answer", async () => {
  // The first model is busy and the next one refuses the request itself: four callers, four readable answers.
  const router = fake((model) => (model === "google/gemma-4-31b-it:free" ? 429 : 400));
  const fetch = freeModelFetch(router.fetch);
  const answers = await Promise.all([1, 2, 3, 4].map(() => ask(fetch, "google/gemma-4-31b-it:free")));
  for (const answer of answers) assert.equal(typeof (await answer.text()), "string");
  // A server error is passed on as it came, with no second model tried.
  const down = fake(() => 500);
  const answer = await ask(freeModelFetch(down.fetch), "google/gemma-4-31b-it:free");
  assert.equal(answer.status, 500);
  assert.equal(down.sent.length, 1);
  // A model that is gone (404) and has no free replacement keeps its own 404.
  const gone = fake(() => 404);
  assert.equal((await ask(freeModelFetch(gone.fetch), "typo/model:free")).status, 404);
});

test("a busy first model and a refused key on the next one: the visitor sees the refused key, not 'busy'", async () => {
  for (const status of [401, 400]) {
    const router = fake((model) => (model === "google/gemma-4-31b-it:free" ? 429 : status));
    const told = [];
    const answers = await Promise.all([1, 2, 3].map(() => ask(freeModelFetch(router.fetch, (t) => told.push(t)), "google/gemma-4-31b-it:free")));
    const texts = await Promise.all(answers.map((a) => a.text()));
    assert.ok(answers.every((a) => a.status === status || a.status === 429));
    assert.ok(answers.some((a) => a.status === status), `nobody saw the ${status}`);
    assert.ok(!texts.some((t) => /busy right now/.test(t)), "a real error was shown as busy");
    assert.deepEqual(told, []);
  }
});
