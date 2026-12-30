// The yes by phone and the record of the day, in a real browser, with the scripted run (no key).
//   node tests/browser/phone.mjs <picture folder>
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { startChrome } from "./chrome.mjs";
const [shots] = process.argv.slice(2);
await mkdir(shots, { recursive: true });
const chrome = await startChrome("phone");
try {
  const page = await chrome.open("http://127.0.0.1:8490/");
  const size = (width, height) => page.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: width < 600 });
  const click = (sel) => page.run(`document.querySelector(${JSON.stringify(sel)}).click()`);
  const lines = () => page.run('[...document.querySelectorAll("#record-list li")].map((e) => e.innerText)');
  await size(1280, 720);
  await page.until('/needs your AI/.test(document.querySelector("#assistant-status")?.textContent)', "loaded");
  assert.equal(await page.run('document.querySelector("#record").hidden'), true, "an empty record shows");
  await click("#demo");
  await page.until('!!document.querySelector("#ns-msgs .shared-consent [data-d=allow]")', "the card");
  await click("#ns-msgs .shared-consent [data-d=allow]");
  await page.until('document.querySelector("#ns-msgs").innerText.includes("The new day is on the page")', "the new day");
  await click("#dock-close");
  // The bar under the chat never covers the typing box.
  const clear = () => page.run('(()=>{const m=document.querySelector("#ns-msgs").lastElementChild;m.scrollIntoView({block:"end"});const bar=document.querySelector(".dock .try").getBoundingClientRect();return (bar.height?bar.top:innerHeight)-document.querySelector("#ns-input").getBoundingClientRect().bottom})()');
  // If the free host shows its badge in the corner, no button of the panel is under it.
  const badge = async (when) => {
    await page.run('document.body.insertAdjacentHTML("beforeend", \'<div id="badge" style="position:fixed;right:18px;bottom:18px;width:171px;height:38px;background:#0a8;z-index:99999"></div>\')');
    for (const [w, h] of [[1280, 720], [360, 640], [320, 640]]) {
      await size(w, h);
      await clear();
      await page.shot(join(shots, `phone7_badge_${when.replaceAll(" ", "_")}_${w}.png`));
      const under = await page.run('(()=>{const r=document.querySelector("#badge").getBoundingClientRect();return [...document.querySelectorAll("#dock .try button, #dock #ns-input, #dock #ns-send")].filter((e)=>e.offsetParent).map((e)=>[e.id,e.getBoundingClientRect()]).filter(([,b])=>b.right>r.left&&b.left<r.right&&b.bottom>r.top&&b.top<r.bottom).map(([id])=>id)})()');
      assert.deepEqual(under, [], `under the badge ${when} at ${w}`);
      assert.ok(await clear() >= 0, `the bar covers the typing box at ${w}`);
    }
    await page.run('document.querySelector("#badge").remove()');
  };
  await click("#talk");
  assert.equal(await page.run('!!document.querySelector("#demo-halves").offsetParent'), true, "the museum button is not there");
  await badge("with the bar");
  await size(1280, 720);
  assert.ok(await clear() >= 0, `the bar covers the typing box by ${-(await clear())} px`);
  await size(375, 812);
  await page.shot(join(shots, "phone4_panel.png"));
  assert.ok(await clear() >= 0, "the bar covers the typing box on a phone");
  await click("#dock-see");
  assert.equal(await page.run('document.body.classList.contains("talking")'), false);
  await page.shot(join(shots, "phone5_day.png"));
  await size(1280, 720);
  assert.match(await page.run('document.querySelector("#dropped").textContent'), /^Not today: the museum\. It offered 17:00, and that does not fit this day\.$/);
  assert.match(await page.run('document.querySelector(".site-museum .state-word").textContent'), /^Left out today/);
  const YES = '[aria-label="Brindle Coaches said yes to 14:40 by phone"]';
  await page.run(`document.querySelector(${JSON.stringify(YES)}).scrollIntoView({ block: "center" })`);
  await page.shot(join(shots, "phone1_three_buttons.png"));
  await click(YES);
  assert.match(await page.run('document.querySelector(".stop-coach .state").innerText'), /By phone, no receipt/);
  const all = await lines();
  assert.equal(all.filter((line) => /asked, with this desk’s OK: “32 people, /.test(line)).length, 4, all.join("\n"));
  assert.equal(all.filter((line) => /: answered: /.test(line)).length, 4, all.join("\n"));
  assert.match(all[0], /pick-up moved from 11:40 to 14:40\. No fee\. They said yes by phone, this desk entered it, no receipt\./);
  const count = all.length;
  await click('[aria-label="Take back the yes by phone from Brindle Coaches"]');
  assert.equal(await page.run(`!!document.querySelector(${JSON.stringify(YES)})`), true, "the change did not come back");
  await click(YES);
  // The next company answers in its own window: that line has a receipt.
  await click("#next");
  const win = await chrome.popup("/change.html");
  await win.page.until('!document.querySelector("#buttons").hidden', "the company's window");
  await win.page.run('document.querySelector("#yes").click()');
  await page.until('/This desk confirmed it/.test(document.querySelector("#record-list").innerText)', "the confirmed line");
  await chrome.closeTarget(win.target);
  assert.equal((await lines()).length, count + 3);
  assert.match((await lines())[3], /This desk confirmed it in their window, receipt [A-Z]+-\d+-[0-9A-F]{4}\./);
  // What Copy puts on the clipboard, read through a stand-in: the real clipboard is this computer's own.
  await page.run('Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: async (t) => { window.copied = t; } } })');
  await click("#record-copy");
  await page.until('document.querySelector("#record-said").textContent === "Copied."', "copied");
  const copied = await page.run("window.copied");
  assert.equal(copied.split("\n").length, count + 5);
  assert.match(copied, /^Wayfold Tours, \d{4}-\d\d-\d\d, 32 people, landing 13:40\n/);
  assert.match(copied, /Made-up example: nothing is really booked\.$/);
  await page.run('Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: async () => { throw new Error("no"); } } })');
  await click("#record-copy");
  await page.until('/did not allow copying/.test(document.querySelector("#record-said").textContent)', "a refused copy");
  await page.run('document.querySelector("#record").scrollIntoView({ block: "center" })');
  await page.shot(join(shots, "phone2_record.png"));
  await size(375, 812);
  assert.ok(await page.run("document.documentElement.scrollWidth") <= 375, "too wide on a phone");
  await page.run('document.querySelector("#record").scrollIntoView({ block: "center" })');
  await page.shot(join(shots, "phone3_record_small.png"));
  // A new landing time opens the bookings again. The yes by phone keeps its mark and can still be taken back.
  await size(1280, 720);
  const BACK = '[aria-label="Take back the yes by phone from Brindle Coaches"]';
  const coachRow = () => page.run('document.querySelector(".stop-coach").innerText');
  await page.run('(()=>{const i=document.querySelector("#landing");i.value="13:45";i.dispatchEvent(new Event("input",{bubbles:true}));i.dispatchEvent(new Event("change",{bubbles:true}));i.form?.requestSubmit?.()})()');
  await page.until('/Still possible|Missed/i.test(document.querySelector(".stop-coach").innerText)', "the bookings open again");
  assert.match(await coachRow(), /By phone, no receipt/i);
  await page.run(`document.querySelector(${JSON.stringify(BACK)}).scrollIntoView({ block: "center" })`);
  await page.shot(join(shots, "phone6_new_landing.png"));
  await click(BACK);
  assert.match(await coachRow(), /11:40/);
  assert.doesNotMatch(await coachRow(), /By phone/i);
  // An evening time in the American way, typed in the chat.
  await click("#talk");
  await page.run('(()=>{const i=document.querySelector("#ns-input");i.focus();i.value="Dinner by 7:30 pm please";i.dispatchEvent(new Event("input",{bubbles:true}));document.querySelector("#ns-send").click()})()');
  await page.until('/19:30/.test(document.querySelector("#wishes").innerText)', "the evening wish");
  assert.doesNotMatch(await page.run('document.querySelector("#wishes").innerText'), /07:30/);
  await badge("without the bar");
  assert.deepEqual(page.errors, []);
  console.log(JSON.stringify({ record: await lines(), copied }, null, 1));
} finally { chrome.stop(); }
