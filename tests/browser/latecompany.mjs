// A company whose page does not open for the tour page's assistant in the runtime's ten seconds.
// First it never opens: the day must still be planned with the other three. Then it opens late: its answer must count.
//   node tests/browser/latecompany.mjs [tour address] [part of the company's address]
import assert from "node:assert/strict";
import { startChrome, wait } from "./chrome.mjs";
const [tour = "http://127.0.0.1:8490/", company = "localhost:8493"] = process.argv.slice(2);
const chrome = await startChrome("latecompany");
try {
  for (const [deaf, expected] of [[1e9, ["Tern & Thyme"]], [13000, []]]) {
  const page = await chrome.open("about:blank");
  // The company's hidden page loads, but its "ready" never arrives.
  await page.send("Page.addScriptToEvaluateOnNewDocument", { source: `if (top === self) { let first = 0; addEventListener("message", (e) => { if (!e.origin.endsWith("//${company}")) return; first ||= Date.now(); if (Date.now() - first < ${deaf}) e.stopImmediatePropagation(); }, true); }` });
  await page.send("Page.navigate", { url: tour });
  await page.until('/needs your AI/.test(document.querySelector("#assistant-status")?.textContent)', "loaded");
  await page.run('document.querySelector("#demo").click()');
  await page.until('!!document.querySelector("#ns-msgs .shared-consent [data-d=allow]")', "the card");
  const from = Date.now();
  await page.run('document.querySelector("#ns-msgs .shared-consent [data-d=allow]").click()');
  let done = false;
  while (!done && Date.now() - from < 60000) { await wait(200); done = await page.run('document.querySelector("#ns-msgs").innerText.includes("The new day is on the page")'); }
  const seconds = (Date.now() - from) / 1000;
  const silent = await page.run('import("/js/page.js").then(({App})=>App.day.read().noAnswerFrom)');
  const waiting = await page.run(`document.querySelectorAll('.ns-action-window [data-d="open"]').length`);
  console.log(JSON.stringify({ done, seconds, silent, waiting, errors: page.errors }));
  assert.ok(done, "the day was never planned");
  assert.deepEqual(silent, expected);
  assert.equal(waiting, 0);
  }
} finally { chrome.stop(); }
