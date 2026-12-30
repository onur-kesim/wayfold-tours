// The runtime's "90 seconds" notice: the page must not say "nothing changed" when the day did change,
// and the notice must go when the next message starts.
//   node tests/browser/timelimit.mjs
import assert from "node:assert/strict";
import { startChrome } from "./chrome.mjs";
const chrome = await startChrome("timelimit");
const late = `document.querySelector("#ns-msgs").append(Object.assign(document.createElement("div"),{textContent:"The agents did not finish within the 90 seconds each message gets."}))`;
const notice = 'document.querySelector("#message").textContent';
try {
  const page = await chrome.open("http://127.0.0.1:8490/");
  await page.until('/needs your AI/.test(document.querySelector("#assistant-status")?.textContent)', "loaded");
  await page.run(late);
  await page.until(`/nothing changed/.test(${notice})`, "nothing changed yet");
  await page.run('document.querySelector("#demo").click()');
  await page.until('!!document.querySelector("#ns-msgs .shared-consent [data-d=allow]")', "the card");
  assert.equal(await page.run(notice), "", "the old notice stayed during the next message");
  await page.run('document.querySelector("#ns-msgs .shared-consent [data-d=allow]").click()');
  await page.until('document.querySelector("#ns-msgs").innerText.includes("The new day is on the page")', "the new day");
  await page.run(late);
  await page.until(`/^The new day is on the page/.test(${notice})`, "the changed day in the notice");
  assert.deepEqual(page.errors, []);
  console.log("yavas ok");
} finally { chrome.stop(); }
