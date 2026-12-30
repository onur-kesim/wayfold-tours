/*!
 * MIT License. Copyright (c) 2026 Onur Kesim
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy of this software
 * and associated documentation files (the "Software"), to deal in the Software without
 * restriction, including without limitation the rights to use, copy, modify, merge, publish,
 * distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the
 * Software is furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all copies or
 * substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING
 * BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND
 * NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM,
 * DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
 */
// When a free model on OpenRouter is busy, use the next free one, and say so.
//
// It only acts on requests to OpenRouter whose model name ends in ":free", and it only ever
// swaps in another model whose name ends in ":free", so it cannot spend the visitor's money.
// The visitor's key goes to the same address as before, and nowhere else. The list of models
// is read without the key. Any site on the reference runtime can load this file before the
// runtime: <script type="module" src="js/free-model.js"></script>
const ROUTER = "https://openrouter.ai/api/v1";
const FREE = /:free$/;
/** Free models that made tool calls for this site, most recently checked first. */
const KNOWN = ["nvidia/nemotron-3.5-super-vl:free"];
// Busy, or gone from the free list. Any other refusal, such as a wrong key or a bad request, is passed on as it is.
const BUSY = new Set([404, 429, 503]);
const MOST_TRIES = 3;

/**
 * Wrap a fetch function.
 *
 * :param real: The fetch to use.
 * :param tell: Called with {from, to, status} when another free model takes over, and with {note} for the visitor.
 * :return: A fetch that retries busy free models on OpenRouter with another free model.
 */
export function freeModelFetch(real, tell = () => {}) {
  let use = null; // The free model that worked last.
  let finding = null; // One search at a time, shared by requests that fail together.
  let list = null;
  const refusal = (message) => new Response(JSON.stringify({ error: { message } }), { status: 429, headers: { "content-type": "application/json" } });
  const others = async (not) => {
    list ??= real(`${ROUTER}/models`).then((r) => r.json()).then((d) => d.data.filter((m) => FREE.test(m.id) && m.supported_parameters?.includes("tools")).map((m) => m.id), () => []);
    const free = await list;
    return [...KNOWN.filter((id) => free.includes(id) || !free.length), ...free.filter((id) => !KNOWN.includes(id))].filter((id) => !not.includes(id) && FREE.test(id));
  };
  const send = (url, options, body, model) => real(url, { ...options, body: JSON.stringify({ ...body, model }) });

  return async function fetchWithFreeModels(url, options = {}) {
    const address = String(url?.url ?? url);
    let body = null;
    if (address === `${ROUTER}/chat/completions` && typeof options.body === "string") {
      try { body = JSON.parse(options.body); } catch { body = null; }
    }
    if (!body || !FREE.test(String(body.model))) return real(url, options);
    const model = use ?? body.model;
    const first = await send(url, options, body, model);
    if (first.ok || !BUSY.has(first.status)) return first;
    const why = await first.clone().text().catch(() => "");
    // The account's own limits: another model does not help.
    if (/free-models-per-day/.test(why)) {
      tell({ note: "Your OpenRouter account has used its free requests for today." });
      // The runtime shows the first sentence only, so the way out is in it.
      return refusal("Your OpenRouter account has used its free requests for today: press “Try the demo, no key” above, or choose another provider");
    }
    if (/free-models-per-min/.test(why)) {
      tell({ note: "OpenRouter allows a limited number of free requests a minute. Wait a minute, then ask again." });
      return refusal("OpenRouter allows a limited number of free requests a minute: wait a minute, then ask again");
    }
    // The model is busy or gone. Requests that fail together share one search for another free model.
    finding ??= (async () => {
      const tried = [model];
      for (const next of (await others(tried)).slice(0, MOST_TRIES)) {
        tried.push(next);
        const answer = await send(url, options, body, next);
        if (answer.ok) return { model: next, answer };
        // Another model answers with a real error, such as a wrong key: stop looking and show that error.
        if (!BUSY.has(answer.status)) return { model: null, error: answer };
      }
      return { model: null };
    })();
    const mine = finding;
    const found = await mine;
    if (finding === mine) finding = null;
    if (!found.model) {
      // A real error from another model is shown as it came, to the request that met it. The others,
      // and a first refusal that was not "busy", keep their own first answer.
      if (found.error) { const error = found.error; found.error = null; found.real = true; return error; }
      if (found.real || (first.status !== 429 && first.status !== 503)) return first;
      tell({ note: "The free models on OpenRouter are busy right now." });
      return refusal("The free models on OpenRouter are busy right now: wait a minute, or press “Try the demo, no key” above");
    }
    if (use !== found.model) tell({ from: model, to: found.model, status: first.status });
    use = found.model;
    // The request that found the model keeps its answer. The others ask the new model themselves.
    if (found.answer) { const answer = found.answer; found.answer = null; return answer; }
    return send(url, options, body, use);
  };
}

if (typeof window !== "undefined" && typeof window.fetch === "function" && !window.freeModelsOn) {
  window.freeModelsOn = true;
  window.fetch = freeModelFetch(window.fetch.bind(window), ({ from, to, status, note }) => {
    const line = document.querySelector("#assistant-status");
    if (line) line.textContent = note ?? `The free model ${from} ${status === 404 ? "is not offered now" : "is busy"}, so the assistant uses the free model ${to} instead.`;
  });
}
