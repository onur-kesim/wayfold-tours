// Refusals, wrong receipts, busy models and the keyboard, in headless Chrome.
// No key and no AI: the page's own scripted run plays the model's part.
//   node tests/browser/refusals.mjs <screenshot folder>
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { countingProxy, startChrome, wait } from "./chrome.mjs";

const [shots] = process.argv.slice(2);
await mkdir(shots, { recursive: true });
const TOUR = "http://127.0.0.1:8490/";
const proxy = await countingProxy();
const chrome = await startChrome("refusals", proxy.args);
const report = {};
const CARDS = 'document.querySelectorAll("#ns-msgs .ns-consent:not(.ns-action-window)").length';
const TO_COMPANIES = 'performance.getEntriesByType("resource").filter((r) => /:849[1-4]/.test(r.name)).length + document.querySelectorAll(\'iframe[src*=":849"]\').length';
const day = (page) => page.run('import("/js/page.js").then(({ App }) => App.day.read())');
// Every visible piece of text outside the runtime's own panels, with its contrast to what is behind it.
const CONTRAST = `(() => {
  const lum = ([r, g, b]) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const rgb = (text) => text.match(/[\\d.]+/g).map(Number);
  const behind = (el) => { for (let e = el; e; e = e.parentElement) { const c = rgb(getComputedStyle(e).backgroundColor); if (c.length < 4 || c[3] === 1) return c; if (c[3] > 0) return null; } return [255, 255, 255]; };
  const low = [];
  let checked = 0;
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const el = node.parentElement;
    if (!node.textContent.trim() || !el.checkVisibility() || el.closest(".sr-only, script, style")) continue;
    if (el.closest("#agent-app") && !el.closest(".shared-consent")) continue;
    const back = behind(el);
    if (!back) continue;
    const [a, b] = [lum(rgb(getComputedStyle(el).color)), lum(back)].sort((x, y) => y - x);
    const ratio = (a + 0.05) / (b + 0.05);
    checked += 1;
    if (ratio < 4.5) low.push(node.textContent.trim().slice(0, 30) + " " + ratio.toFixed(2));
  }
  return { checked, low };
})()`;
const NAMELESS = `[...document.querySelectorAll("button, a[href], input, textarea, select")].filter((el) => el.checkVisibility() && !(el.closest("#agent-app") && !el.closest(".shared-consent"))).filter((el) => !(el.getAttribute("aria-label") || el.textContent.trim() || el.labels?.length || el.title)).map((el) => el.outerHTML.slice(0, 80))`;

try {
  // --- 1. The scripted run: no key, one click, one card, nothing leaves this computer ---
  const page = await chrome.open(TOUR);
  await page.until('/needs your AI/.test(document.querySelector("#assistant-status")?.textContent)', "assistant loaded without a key");
  await page.shot(join(shots, "refusals1_first_screen.png"));
  report.first = await page.run('[document.querySelector(".eyebrow").textContent, document.querySelector("#headline").textContent, document.querySelector("#demo").textContent].join(" | ")');
  assert.equal(await page.run(NAMELESS + ".length"), 0, "a control without a name on the first screen");
  await page.run('document.querySelector("#demo").click()');
  await page.until(`${CARDS} === 1`, "the shared card");
  await wait(500);
  assert.equal(await page.run(TO_COMPANIES), 0, "a company was contacted before the yes");
  assert.equal(await page.run('document.querySelector("#scripted").checkVisibility() && /no AI/i.test(document.querySelector("#scripted").textContent)'), true, "the scripted run is not labelled");
  assert.equal(await page.run('document.querySelector("#agent-app .ns-llmbadge")?.checkVisibility() ?? false'), false, "the runtime's model badge still shows");
  await page.shot(join(shots, "refusals2_demo_card.png"));
  await page.run('document.querySelector("#ns-msgs .shared-consent [data-d=allow]").click()');
  await page.until('document.querySelector("#ns-msgs").innerText.includes("The new day is on the page")', "the scripted answer");
  assert.equal(await page.run(CARDS), 1, "more than one card");
  assert.equal(await page.run('performance.getEntriesByType("resource").filter((r) => !/^http:\\/\\/(127\\.0\\.0\\.1|localhost)[:/]/.test(r.name)).length'), 0, "the tour page itself asked for something outside this computer");
  const first = await day(page);
  assert.equal(first.noDayFits, false);
  assert.ok(first.bookings.filter((b) => b.state === "needs the guide's OK").length >= 2);
  assert.deepEqual(first.noAnswerFrom, []);
  report.companies = await page.run('[...document.querySelectorAll("#companies .state-word")].map((e) => e.textContent).join(", ")');
  assert.match(report.companies, /^((Answered: (needs your OK|no change needed)|Left out today. Its old booking still stands.)(, )?){4}$/);
  report.options = await page.run('[...document.querySelectorAll("#options .option")].map((e) => e.innerText.replace(/\\n/g, ": "))');
  assert.ok(report.options.length <= 3, `${report.options.length} options`);

  // --- 1b. The guide's own question to one company: can the group come in two halves? ---
  report.before = await page.run('document.querySelector(".stop-museum .fact")?.textContent ?? ""');
  await page.run('document.querySelector("#demo-halves").click()');
  await page.until('!!document.querySelector("#ns-msgs .own-consent [data-d=allow]")', "a card of its own for the guide's question");
  report.ownCard = await page.run('document.querySelector("#ns-msgs .own-consent").innerText');
  assert.match(report.ownCard, /not one of the prepared questions/);
  assert.match(report.ownCard, /localhost:8492/);
  assert.match(report.ownCard, /32 people, \d{4}-\d\d-\d\d, from \d\d:\d\d: can the group come in two halves\?/);
  assert.equal(await page.run('document.querySelectorAll("#ns-msgs [data-d=always]").length'), 0);
  await page.run('document.querySelector("#day-title").scrollIntoView()');
  await page.shot(join(shots, "refusals3b_own_question.png"));
  await page.run('document.querySelector("#ns-msgs .own-consent [data-d=allow]").click()');
  await page.until('document.querySelector("#ns-msgs").innerText.includes("planned again with it, as two halves")', "the museum's answer about two halves");
  report.museumSaid = await page.run('[...document.querySelectorAll("#ns-msgs .ns-msg.bot:not(.ns-consent)")].at(-1).innerText');
  assert.match(report.museumSaid, /Their answer: “We can offer this\. In two halves: 16 at \d\d:\d\d and 16 at \d\d:\d\d/);
  const halves = await day(page);
  assert.equal(halves.bookings[1].inTwoHalves.length, 2, "the day does not use the two halves");
  const stay = (d) => { const m = d.day.stops.find((s) => s.stop === "museum"); return m ? Number(m.to.slice(0, 2)) * 60 + Number(m.to.slice(3)) - Number(m.from.slice(0, 2)) * 60 - Number(m.from.slice(3)) : 0; };
  assert.equal(stay(first), 0, "the plain times already hold a museum visit");
  assert.ok(stay(halves) >= 75, "two halves did not bring the museum back");
  report.gain = await page.run('document.querySelector("#news").innerText');
  assert.match(report.gain, /The museum is back, for 1 h 15 min\./);
  report.halves = { museumBefore: first.day.stops.find((s) => s.stop === "museum"), museumAfter: halves.day.stops.find((s) => s.stop === "museum"), parts: halves.bookings[1].inTwoHalves, row: await page.run('[...document.querySelectorAll(".stop-museum .fact")].map((e) => e.textContent).join(" ")') };
  await page.shot(join(shots, "refusals3c_two_halves.png"));

  // --- 1c. A typed question to a company that has no such way: a plain no, and nothing changes ---
  const ask = async (text) => page.run(`(() => { const box = document.querySelector("#ns-input"); box.value = ${JSON.stringify(text)}; box.dispatchEvent(new Event("input", { bubbles: true })); document.querySelector("#ns-send").click(); })()`);
  const answerCard = async (what) => { await page.until('!!document.querySelector("#ns-msgs .own-consent [data-d=allow]")', what); await page.run('document.querySelector("#ns-msgs .own-consent [data-d=allow]").click()'); };
  const lastSaid = () => page.run('[...document.querySelectorAll("#ns-msgs .ns-msg.bot:not(.ns-consent)")].at(-1).innerText');
  const dayBefore = JSON.stringify((await day(page)).day);
  await ask("Could the hotel take us in two halves?");
  await answerCard("a card for the hotel question");
  await page.until('/Hotel Saltmarsh cannot do that/.test(document.querySelector("#ns-msgs").innerText)', "the hotel's plain no");
  report.hotelSaid = await lastSaid();
  assert.match(report.hotelSaid, /Their answer: “No\. Hotel Saltmarsh cannot do that, and has no other way to offer\. Its plain times are all it has\.” The day is unchanged\./);
  assert.equal(JSON.stringify((await day(page)).day), dayBefore, "a no changed the day");
  assert.deepEqual((await day(page)).noAnswerFrom, [], "a company that said no counts as silent");
  // --- 1d. Another way, typed in other words: the museum offers a paid late entry, and the page weighs it ---
  await ask("Can the museum let us in later than usual?");
  await answerCard("a card for the after-hours question");
  await page.until('/After hours: 17:30 to 18:30, 96 USD/.test(document.querySelector("#ns-msgs").innerText)', "the museum's after-hours entry");
  report.lateSaid = await lastSaid();
  assert.match(report.lateSaid, /Today’s plan is better without it, so the day is unchanged\./);
  assert.equal((await day(page)).bookings[1].otherWay, "two halves", "a paid late entry replaced the free halves");
  assert.equal((await day(page)).day.extraFeesUsd, 0);
  await page.run("scrollTo(0, 0)");
  await page.shot(join(shots, "refusals3_demo_day.png"));

  assert.deepEqual((await page.run(CONTRAST)).low, [], "text with too little contrast with the card of its own on screen");

  // --- 2. A wish in the scripted run: it shows as a chip, binds the day and can be removed ---
  await page.run('document.querySelector("#demo-wish").click()');
  await page.until('document.querySelectorAll("#wishes .chip").length === 2', "two wishes on the page");
  const wished = await day(page);
  assert.deepEqual(wished.wishes, ["Leave out the old town walk", "No extra fees"]);
  assert.ok(!wished.day.stops.some((s) => s.stop === "walk") && wished.day.extraFeesUsd === 0);
  await page.run('document.querySelector("#day-title").scrollIntoView()');
  await page.shot(join(shots, "refusals4_wish.png"));
  await page.run('document.querySelector("#wishes .chip button").click()');
  assert.deepEqual((await day(page)).wishes, ["No extra fees"]);
  // A typed sentence in the scripted run gets an honest answer, not a made-up one.
  // A yes that was never used must not carry over to the next message.
  await page.run('import("/js/shared-consent.js").then(({ SharedConsent }) => SharedConsent.granted.set("localhost:8492\\nleft over", { decision: "allow", until: Date.now() + 100000 }))');
  await page.run('const i = document.querySelector("#ns-input"); i.value = "Make dinner earlier please"; i.dispatchEvent(new Event("input", { bubbles: true })); document.querySelector("#ns-send").click()');
  await page.until('document.querySelector("#ns-msgs").innerText.includes("no AI reads your words")', "the script says it is a script");
  assert.equal(await page.run('import("/js/shared-consent.js").then(({ SharedConsent }) => SharedConsent.granted.size)'), 0, "an unused yes was kept for the next message");
  await page.run('document.querySelector("#wishes .chip button").click()');

  // --- 3. Another option, chosen by the guide ---
  const second = await page.run('document.querySelectorAll("#options .option")[1].click(); import("/js/page.js").then(({ App }) => [App.day.goal, App.day.read().options.find((o) => o.chosen)?.option])');
  assert.equal(second[1], 2, "the second option is not the chosen one");
  await page.run('document.querySelectorAll("#options .option")[0].click()');

  // --- 4. A company whose window confirms another time than asked ---
  const staff = await chrome.open("http://localhost:8492/");
  await staff.until('document.querySelectorAll("#times li").length > 0', "the museum's own page");
  assert.equal(await staff.run(NAMELESS + ".length"), 0, "a control without a name on a company page");
  await staff.run('document.querySelector(".switch").open = true; document.querySelector("#other-time").click()');
  await staff.shot(join(shots, "refusals5_company_side.png"));
  const wanted = (await day(page)).bookings[1].now;
  await page.run('[...document.querySelectorAll("#day button.main")].find((b) => b.getAttribute("aria-label").includes("Alder")).click()');
  const { page: win, target } = await chrome.popup(":8492/change.html");
  await win.until('!document.querySelector("#buttons").hidden', "the museum's window");
  await win.run('document.querySelector("#yes").click()');
  await page.until('/confirmed something other than/.test(document.querySelector("#message").textContent)', "the page refuses the receipt");
  const after = await day(page);
  assert.equal(after.bookings[1].state, "needs the guide's OK", "a receipt for another time was taken as a yes");
  assert.equal(after.bookings[1].now, wanted);
  report.refused = await page.run('document.querySelector("#message").textContent');
  await page.run("scrollTo(0, 0)");
  await page.shot(join(shots, "refusals6_refused_receipt.png"));
  await chrome.closeTarget(target);
  await staff.run('document.querySelector("#other-time").click()');

  // --- 5. The whole story with the keyboard only, in a fresh tab ---
  const keys = await chrome.open(TOUR);
  await keys.until('/needs your AI/.test(document.querySelector("#assistant-status")?.textContent)', "assistant loaded");
  const press = async (key, code = key, more = {}) => { for (const type of ["keyDown", "keyUp"]) await keys.send("Input.dispatchKeyEvent", { type, key, code, windowsVirtualKeyCode: { Tab: 9, Enter: 13, " ": 32 }[key], text: type === "keyDown" && key === "Enter" ? "\r" : undefined, ...more }); };
  let presses = 0;
  const tabTo = async (test, what) => {
    for (let i = 0; i < 200; i += 1) {
      if (await keys.run(`(() => { const el = document.activeElement; return Boolean(el) && (${test})(el); })()`)) return;
      await press("Tab");
      presses += 1;
    }
    throw new Error(`The keyboard never reached ${what}. Focus is on ${await keys.run("document.activeElement?.outerHTML.slice(0, 120)")}`);
  };
  await tabTo('(el) => el.id === "demo"', "the scripted run button");
  await press("Enter");
  await keys.until(`${CARDS} === 1`, "the card, by keyboard");
  await tabTo('(el) => el.dataset.d === "allow"', "the card's send button");
  await press("Enter");
  await keys.until('document.querySelector("#ns-msgs").innerText.includes("The new day is on the page")', "the day, by keyboard");
  const PORT = { Brindle: 8491, Alder: 8492, Tern: 8493, Saltmarsh: 8494 };
  for (let n = 0; n < 4; n += 1) {
    const label = await keys.run('document.querySelector("#day button.main")?.getAttribute("aria-label") ?? ""');
    if (!label) break;
    const [name, port] = Object.entries(PORT).find(([word]) => label.includes(word));
    await tabTo(`(el) => el.matches("#day button.main") && el.getAttribute("aria-label").includes("${name}")`, `${name}'s confirm button`);
    await press("Enter");
    const opened = await chrome.popup(`:${port}/change.html`);
    await opened.page.until('!document.querySelector("#buttons").hidden', `${name}'s window`);
    // The window puts focus on its title, so one Tab reaches its first button.
    await opened.page.send("Input.dispatchKeyEvent", { type: "keyDown", key: "Tab", code: "Tab", windowsVirtualKeyCode: 9 });
    await opened.page.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Tab", code: "Tab", windowsVirtualKeyCode: 9 });
    assert.equal(await opened.page.run("document.activeElement.id"), "yes", `${name}: Tab did not reach the confirm button`);
    for (const type of ["keyDown", "keyUp"]) await opened.page.send("Input.dispatchKeyEvent", { type, key: "Enter", code: "Enter", windowsVirtualKeyCode: 13, text: type === "keyDown" ? "\r" : undefined });
    await keys.until(`import("/js/page.js").then(({ App }) => App.day.read().bookings.find((b) => b.company.includes("${name}")).state === "confirmed")`, `${name} confirmed by keyboard`);
    await chrome.closeTarget(opened.target);
  }
  const done = await day(keys);
  assert.ok(done.bookings.every((b) => ["confirmed", "stays as booked"].includes(b.state) || (b.state === "dropped today" && b.company === "Alder Harbour Museum")), "the keyboard did not finish the day");
  report.keyboard = { tabPresses: presses, end: await keys.run('document.querySelector("#headline").textContent + " | " + document.querySelector("#summary").textContent') };
  await keys.run("scrollTo(0, 0)");
  await keys.shot(join(shots, "refusals7_keyboard_done.png"));

  // --- 6. Contrast and names, in the fullest state; then the same at phone width ---
  report.contrast = await page.run(CONTRAST);
  assert.deepEqual(report.contrast.low, [], "text with too little contrast on the tour page");
  report.contrastCompany = await staff.run(CONTRAST);
  assert.deepEqual(report.contrastCompany.low, [], "text with too little contrast on a company page");
  assert.equal(await page.run(NAMELESS + ".length"), 0, "a control without a name in the full state");
  report.phone = {};
  for (const [name, target_] of [["tour full", page], ["tour confirmed", keys], ["museum", staff]]) {
    await target_.send("Emulation.setDeviceMetricsOverride", { width: 375, height: 812, deviceScaleFactor: 2, mobile: true });
    await wait(500);
    report.phone[name] = await target_.run("document.documentElement.scrollWidth - 375");
    assert.ok(report.phone[name] <= 0, `${name} is ${report.phone[name]} px too wide at 375`);
    await target_.run("scrollTo(0, 0)");
    await target_.shot(join(shots, `refusals8_phone_${name.replace(" ", "_")}.png`));
  }
  await page.send("Page.bringToFront");
  await page.run('document.querySelector("#day-title").scrollIntoView()');
  await wait(300);
  await page.shot(join(shots, "refusals8_phone_day.png"));

  // --- 7. The coach company says no in its own window: the page still finds a day (audit finding) ---
  const fresh = await chrome.open(TOUR);
  await fresh.until('/needs your AI/.test(document.querySelector("#assistant-status")?.textContent)', "a fresh tour page");
  await fresh.run('document.querySelector("#demo").click()');
  await fresh.until('!!document.querySelector("#ns-msgs .shared-consent [data-d=allow]")', "the card");
  await fresh.run('document.querySelector("#ns-msgs .shared-consent [data-d=allow]").click()');
  await fresh.until('document.querySelector("#ns-msgs").innerText.includes("The new day is on the page")', "the day");
  const coachWanted = (await day(fresh)).bookings[0].now;
  const coachStaff = await chrome.open("http://localhost:8491/");
  await coachStaff.until(`!!document.querySelector('[aria-label="Mark as taken: ${coachWanted}"]')`, "the coach company's book");
  await coachStaff.run(`document.querySelector('[aria-label="Mark as taken: ${coachWanted}"]').click()`);
  await fresh.run('[...document.querySelectorAll("#day button.main")].find((b) => b.getAttribute("aria-label").includes("Brindle")).click()');
  const coachWindow = await chrome.popup(":8491/change.html");
  await coachWindow.page.until('/not possible/.test(document.querySelector("#title").textContent)', "the coach company says no");
  await fresh.until('!document.querySelector("#news").hidden', "the page planned again after the coach said no");
  const afterCoach = await day(fresh);
  assert.equal(afterCoach.noDayFits, false, "no day after the coach company said no");
  assert.notEqual(afterCoach.bookings[0].now, coachWanted);
  report.coachNo = { wanted: coachWanted, now: afterCoach.bookings[0].now, news: await fresh.run('document.querySelector("#news").innerText') };
  await chrome.closeTarget(coachWindow.target);
  await coachStaff.run(`document.querySelector('[aria-label="Free again: ${coachWanted}"]').click()`);

  // --- 7b. Two company windows open at once: each receipt still reaches the page (audit finding) ---
  await fresh.run('[...document.querySelectorAll("#day button.main")].find((b) => b.getAttribute("aria-label").includes("Brindle")).click()');
  const firstWindow = await chrome.popup(":8491/change.html");
  await firstWindow.page.until('!document.querySelector("#buttons").hidden', "the coach company's window");
  const other = (await day(fresh)).bookings.find((b) => b.state === "needs the guide's OK" && !b.company.includes("Brindle"));
  const otherPort = { "Alder Harbour Museum": 8492, "Tern & Thyme": 8493, "Hotel Saltmarsh": 8494 }[other.company];
  await fresh.run(`[...document.querySelectorAll("#day button.main")].find((b) => b.getAttribute("aria-label").includes(${JSON.stringify(other.company)})).click()`);
  const secondWindow = await chrome.popup(`:${otherPort}/change.html`);
  await secondWindow.page.until('!document.querySelector("#buttons").hidden', "a second company's window");
  await firstWindow.page.run('document.querySelector("#yes").click()');
  await fresh.until('import("/js/page.js").then(({ App }) => App.day.read().bookings[0].state === "confirmed")', "the first window's receipt, with a second window open");
  await secondWindow.page.run('document.querySelector("#yes").click()');
  await fresh.until(`import("/js/page.js").then(({ App }) => App.day.read().bookings.find((b) => b.company === ${JSON.stringify(other.company)}).state === "confirmed")`, "the second window's receipt");
  await chrome.closeTarget(firstWindow.target);
  await chrome.closeTarget(secondWindow.target);

  // --- 7c. "Don't send": nothing goes out, and no company is called silent (audit finding) ---
  const shy = await chrome.open(TOUR);
  await shy.until('/needs your AI/.test(document.querySelector("#assistant-status")?.textContent)', "a fresh tour page");
  await shy.run('document.querySelector("#demo").click()');
  await shy.until('!!document.querySelector("#ns-msgs .shared-consent [data-d=decline]")', "the card");
  await shy.run('document.querySelector("#ns-msgs .shared-consent [data-d=decline]").click()');
  await shy.until('document.querySelector("#ns-msgs").innerText.includes("Nothing was sent to any company")', "a plain line that nothing was sent");
  assert.equal(await shy.run(TO_COMPANIES), 0, "a company was contacted after Don't send");
  report.declined = { chips: await shy.run('[...document.querySelectorAll("#companies .state-word")].map((e) => e.textContent).join(", ")'), headline: await shy.run('document.querySelector("#headline").textContent') };
  assert.equal(report.declined.chips, "Not asked yet, Not asked yet, Not asked yet, Not asked yet");
  assert.equal(await shy.run(CARDS), 1);

  // --- 8. One company cannot be reached: the page names it and plans with the other three ---
  const lone = await chrome.open("about:blank");
  await lone.send("Network.enable");
  await lone.send("Network.setBlockedURLs", { urls: ["*localhost:8493*"] });
  await lone.send("Page.navigate", { url: TOUR });
  await lone.until('/needs your AI/.test(document.querySelector("#assistant-status")?.textContent)', "a tour page that cannot reach the restaurant");
  await lone.run('document.querySelector("#demo").click()');
  await lone.until('!!document.querySelector("#ns-msgs .shared-consent [data-d=allow]")', "the card");
  await lone.run('document.querySelector("#ns-msgs .shared-consent [data-d=allow]").click()');
  await lone.until('document.querySelector("#ns-msgs").innerText.includes("The new day is on the page")', "a day without the restaurant's answer");
  report.silent = { chip: await lone.run('[...document.querySelectorAll("#companies .company")].map((e) => e.querySelector("b").textContent + ": " + e.querySelector(".state-word").textContent).join("; ")'), summary: await lone.run('document.querySelector("#summary").textContent'), chat: await lone.run('document.querySelector("#ns-msgs").innerText.slice(-200)') };
  assert.match(report.silent.chip, /Tern & Thyme: No answer/);
  assert.match(report.silent.summary, /Tern & Thyme did not answer/);
  assert.match(report.silent.chat, /No answer from Tern & Thyme/);
  assert.deepEqual((await day(lone)).noAnswerFrom, ["Tern & Thyme"]);
  await lone.run("scrollTo(0, 0)");
  await lone.shot(join(shots, "refusals9_silent_company.png"));

  // --- 9. A busy free model on OpenRouter, in the page: the story still finishes, on free models only ---
  const FAKE_OPENROUTER = `if (location.port === "8490" && top === self) {
    sessionStorage.setItem("nsweb-byok-tab-key", "sk-or-v1-not-a-real-key");
    sessionStorage.setItem("nsweb-byok-model", "google/gemma-4-31b-it:free");
    sessionStorage.setItem("nsweb-byok-router", "https://openrouter.ai/api/v1");
    const real = window.fetch.bind(window);
    window.orSent = [];
    window.fetch = async (url, options = {}) => {
      const address = String(url?.url ?? url);
      if (!address.startsWith("https://openrouter.ai/")) return real(url, options);
      if (!options.body) return Response.json({ data: [{ id: "google/gemma-4-31b-it:free", supported_parameters: ["tools"] }, { id: "nvidia/nemotron-3.5-super-vl:free", supported_parameters: ["tools"] }, { id: "acme/paid", supported_parameters: ["tools"] }] });
      const body = JSON.parse(options.body);
      window.orSent.push(body.model);
      if (MODE === "day") return new Response(JSON.stringify({ error: { message: "Rate limit exceeded: free-models-per-day. Add 10 credits to unlock 1000 free model requests per day" } }), { status: 429 });
      if (body.model.startsWith("google/")) return new Response(JSON.stringify({ error: { message: "Provider returned error", metadata: { raw: body.model + " is temporarily rate-limited upstream." } } }), { status: 429 });
      const { scriptedAnswer } = await import("/js/scripted.js");
      const { calls, text } = scriptedAnswer(body);
      const delta = calls.length ? { role: "assistant", tool_calls: calls.map(([name, args], index) => ({ index, id: "f" + window.orSent.length + "_" + index, type: "function", function: { name, arguments: JSON.stringify(args) } })) } : { role: "assistant", content: text };
      const line = (d, finish) => "data: " + JSON.stringify({ choices: [{ index: 0, delta: d, finish_reason: finish }] }) + "\\n\\n";
      return new Response(line(delta, null) + line({}, calls.length ? "tool_calls" : "stop") + "data: [DONE]\\n\\n", { headers: { "content-type": "text/event-stream" } });
    };
  }`;
  const withFake = async (mode) => {
    const tab = await chrome.open("about:blank");
    await tab.send("Page.addScriptToEvaluateOnNewDocument", { source: FAKE_OPENROUTER.replace('MODE === "day"', `"${mode}" === "day"`) });
    await tab.send("Page.navigate", { url: TOUR });
    await tab.until('/connected to this page/.test(document.querySelector("#assistant-status")?.textContent)', "a tour page with an OpenRouter key");
    await tab.run('document.querySelector("#ask").click()');
    return tab;
  };
  const busy = await withFake("busy");
  await busy.until('!!document.querySelector("#ns-msgs .shared-consent [data-d=allow]")', "the card, after the first free model was busy");
  await busy.run('document.querySelector("#ns-msgs .shared-consent [data-d=allow]").click()');
  await busy.until('document.querySelector("#ns-msgs").innerText.includes("The new day is on the page")', "the day on another free model");
  const models = await busy.run("orSent");
  assert.equal(models[0], "google/gemma-4-31b-it:free");
  for (const model of models) assert.match(model, /:free$/, `${model} is not a free model`);
  report.freeModel = { requests: models.length, toTheBusyModel: models.filter((m) => m.startsWith("google/")).length, status: await busy.run('document.querySelector("#assistant-status").textContent') };
  assert.match(report.freeModel.status, /uses the free model nvidia\/nemotron-3\.5-super-vl:free instead/);
  assert.equal((await day(busy)).noDayFits, false);
  await busy.run('document.querySelector("#assistant").scrollIntoView()');
  await busy.shot(join(shots, "refusals10_busy_model.png"));
  const spent = await withFake("day");
  await spent.until('document.querySelector("#ns-msgs").innerText.includes("used its free requests for today")', "the daily limit, in plain words");
  await wait(1500);
  report.dailyLimit = { requests: (await spent.run("orSent")).length, chat: await spent.run('document.querySelector("#ns-msgs").innerText.slice(-330)') };
  assert.equal(report.dailyLimit.requests, 1, "it asked again after the daily limit");
  assert.match(report.dailyLimit.chat, /Try the demo, no key/);
  assert.equal(await spent.run(CARDS), 0);

  // --- Nothing left this computer in the whole run ---
  // Chrome itself calls home for updates, sign-in and autofill, whatever page is open. Those hosts
  // are named here one by one; none of the five sites' files mentions any of them. Anything else fails.
  const CHROME_ITSELF = ["clientservices.googleapis.com", "clients2.google.com", "www.google.com", "www.gstatic.com", "accounts.google.com", "content-autofill.googleapis.com", "update.googleapis.com", "optimizationguide-pa.googleapis.com", "edgedl.me.gvt1.com", "safebrowsingohttpgateway.googleapis.com"];
  const all = [...new Set(proxy.hosts.map((host) => host.replace(/:\d+$/, "")))];
  report.hostsFromThePages = all.filter((host) => !CHROME_ITSELF.includes(host));
  report.hostsFromChromeItself = all.filter((host) => CHROME_ITSELF.includes(host));
  assert.deepEqual(report.hostsFromThePages, [], "a request left this computer");
  assert.deepEqual([...page.errors, ...keys.errors, ...staff.errors, ...fresh.errors, ...shy.errors, ...lone.errors, ...busy.errors, ...spent.errors], [], "page errors");
  console.log(JSON.stringify({ ok: true, ...report }, null, 1));
} finally {
  chrome.stop();
  proxy.close();
}
