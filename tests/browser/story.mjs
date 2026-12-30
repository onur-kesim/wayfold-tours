// The whole five-site story in headless Chrome, with a scripted stand-in for the model.
// No key, no AI provider. Serve the five sites first, then:
//   node tests/browser/story.mjs <screenshot folder>
// It proves the wiring. It says nothing about how a real model behaves.
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { startChrome, wait } from "./chrome.mjs";

const [shots] = process.argv.slice(2);
await mkdir(shots, { recursive: true });
const TOUR = "http://127.0.0.1:8490/";
const PORTS = [8491, 8492, 8493, 8494];

/** Runs in the page: answers model requests from a script and keeps what each agent was sent. */
function standInModel() {
  window.sent = [];
  window.reached = [];
  const real = window.fetch.bind(window);
  const COMPANY = { coach: ["brindle_coaches", "Brindle Coaches"], museum: ["alder_harbour_museum", "Alder Harbour Museum"], restaurant: ["tern_and_thyme", "Tern & Thyme"], hotel: ["hotel_saltmarsh", "Hotel Saltmarsh"] };
  window.fetch = async (url, options = {}) => {
    const address = String(url?.url ?? url);
    if (/:849[1-4]/.test(address)) window.reached.push(address);
    if (!address.includes("api.otari.ai")) return real(url, options);
    if (!options.body) return Response.json({ object: "list", data: [{ id: "alibaba/qwen3.8-flash" }] });
    const { messages, tools = [] } = JSON.parse(options.body);
    const names = tools.map((t) => t.function.name);
    const last = messages.map((m) => m.role).lastIndexOf("user");
    const user = String(messages[last].content);
    const done = messages.slice(last + 1).filter((m) => m.role === "tool").map((m) => m.content);
    let who = "tour_desk";
    let calls = [];
    let text = "";
    if (names.includes("website_find_times")) {
      const key = Object.keys(COMPANY).find((k) => messages[0].content.includes(`assistant of ${COMPANY[k][1]}`));
      who = `partner:${key}`;
      const [, people, date, from] = user.match(/(\d+) people, (\d{4}-\d\d-\d\d).*from (\d\d:\d\d)/) ?? [];
      if (!done.length) calls = [["website_find_times", { people: Number(people), date, from }]];
      else text = "These times are possible.";
    } else {
      const key = Object.keys(COMPANY).find((k) => names.includes(`website_get_${k}_question`));
      if (key) {
        who = `${key}_desk`;
        if (!done.length) calls = [[`website_get_${key}_question`, {}]];
        else if (done.length === 1) {
          const value = JSON.parse(done[0]);
          const question = (value.result ?? value).question;
          calls = [[COMPANY[key][0], { request: window.twist === key ? question.replace("?", "!") : question }]];
        } else text = done[1].startsWith("The user declined") ? "No answer: the guide declined." : `${COMPANY[key][1]} answered.`;
      } else if (/Ask all four/.test(user)) {
        if (!done.length) calls = Object.keys(COMPANY).map((k) => [`${k}_desk`, { request: "ask" }]);
        else if (done.length === 4) calls = [["website_rebuild_day", {}]];
        else text = `ANSWERED ${/"ok":\s*false/.test(done.at(-1)) ? "nobody" : "all"}. The new day is on the page.`;
      } else text = "READY.";
    }
    window.sent.push({ who, names, body: options.body, calls });
    const delta = calls.length ? { role: "assistant", tool_calls: calls.map(([name, args], index) => ({ index, id: `c${window.sent.length}_${index}`, type: "function", function: { name, arguments: JSON.stringify(args) } })) } : { role: "assistant", content: text };
    const line = (d, finish) => `data: ${JSON.stringify({ choices: [{ index: 0, delta: d, finish_reason: finish }] })}\n\n`;
    return new Response(`${line(delta, null)}${line({}, calls.length ? "tool_calls" : "stop")}data: [DONE]\n\n`, { headers: { "content-type": "text/event-stream" } });
  };
}

const chrome = await startChrome("story");
const report = {};
try {
  const openTour = async () => {
    const page = await chrome.open("about:blank");
    await page.send("Page.addScriptToEvaluateOnNewDocument", { source: `if (location.port === "8490" && top === self) (${standInModel})();` });
    await page.send("Page.navigate", { url: TOUR });
    await page.until('/needs your AI/.test(document.querySelector("#assistant-status")?.textContent)', "assistant ready");
    await page.run('__nsweb.engine.byokKey = __nsweb.engine.top.llm.apiKey = "stand-in-local"');
    return page;
  };
  const day = (page) => page.run('import("/js/page.js").then(({ App }) => App.day.read())');
  const HITS = `reached.length + performance.getEntriesByType("resource").filter((r) => /:849[1-4]/.test(r.name)).length + document.querySelectorAll('iframe[src*=":849"]').length`;
  const CARDS = 'document.querySelectorAll("#ns-msgs .ns-consent:not(.ns-action-window)").length';

  // --- Refusing the card sends nothing ---
  const no = await openTour();
  await no.run('document.querySelector("#ask").click()');
  await no.until(`${CARDS} === 1`, "card to refuse");
  await no.run('document.querySelector("#ns-msgs .shared-consent [data-d=decline]").click()');
  await no.until('document.querySelector("#ns-msgs").innerText.includes("ANSWERED nobody")', "answer after refusal");
  assert.equal(await no.run(HITS), 0, "a refused card sends nothing to anyone");
  assert.equal(await no.run(CARDS), 1, "one no covers all four");

  // --- One changed character needs its own card ---
  const twist = await openTour();
  await twist.run('window.twist = "museum"; document.querySelector("#ask").click()');
  await twist.until(`${CARDS} >= 1`, "first card");
  // The altered request may come first, last or between: answer the shared card, then look.
  for (let i = 0; i < 40 && !(await twist.run('!!document.querySelector("#ns-msgs .shared-consent [data-d=allow]")')); i += 1) {
    await twist.run('document.querySelector("#ns-msgs .ns-consent:not(.shared-consent) [data-d=decline]")?.click()');
    await wait(200);
  }
  await twist.run('document.querySelector("#ns-msgs .shared-consent [data-d=allow]").click()');
  await twist.until(`${CARDS} === 2`, "the altered request gets its own card");
  report.ownCard = await twist.run('[...document.querySelectorAll("#ns-msgs .ns-consent:not(.shared-consent)")].map((c) => c.innerText).join()');
  assert.match(report.ownCard, /Alder Harbour Museum/);
  // The card of its own shows the whole altered request and offers no "always allow".
  assert.match(report.ownCard, /at what fee!/);
  assert.equal(await twist.run('document.querySelectorAll("#ns-msgs [data-d=always]").length'), 0, "a card offers always allow");
  await twist.run('document.querySelector("#ns-msgs .ns-consent:not(.shared-consent) [data-d=decline]")?.click()');
  await twist.until('document.querySelector("#ns-msgs").innerText.includes("ANSWERED all")', "answer with three companies");
  assert.ok(!(await twist.run("reached")).some((a) => a.includes(":8492")), "the altered request did not reach the museum");
  // The yes was used up: the same question again needs a new card.
  await twist.run('window.twist = null; document.querySelector("#ask").click()');
  await twist.until(`${CARDS} === 3`, "a used yes does not count again");

  // --- The story ---
  const page = await openTour();
  let clicks = 0;
  let typed = 0;
  const click = async (target, expression) => { clicks += 1; await target.run(`${expression}.click()`); };
  await page.shot(join(shots, "story1_late.png"));
  report.before = await page.run('document.querySelector("#headline").textContent');
  await click(page, 'document.querySelector("#ask")');
  typed += 1; // the button writes this message for the guide
  await page.until(`${CARDS} === 1`, "shared card");
  await wait(500);
  assert.equal(await page.run(HITS), 0, "nothing reached any company before the yes");
  const card = await page.run('document.querySelector("#ns-msgs .shared-consent").innerText');
  for (const port of PORTS) assert.ok(card.includes(`localhost:${port}`), `the card names localhost:${port}`);
  await page.shot(join(shots, "story2_one_card.png"));
  await click(page, 'document.querySelector("#ns-msgs .shared-consent [data-d=allow]")');
  await page.until('document.querySelector("#ns-msgs").innerText.includes("ANSWERED all")', "companies answered");
  assert.equal(await page.run(CARDS), 1, "one card for four companies");
  const sent = await page.run("sent");
  // Every request that went out was on the card, whole.
  const outgoing = sent.flatMap((s) => s.calls).filter(([name]) => /brindle|alder|tern_|saltmarsh/.test(name)).map(([, args]) => args.request);
  assert.equal(outgoing.length, 4);
  for (const text of outgoing) { assert.ok(card.includes(text), "the card showed the whole request"); assert.ok(text.length <= 140); }
  report.requests = outgoing;

  // --- Privacy ---
  // Addresses are looked for with their colon: four bare digits also turn up by chance in the runtime's random call ids.
  const companies = { coach: ["Brindle", ":8491"], museum: ["Alder Harbour Museum", ":8492"], restaurant: ["Tern & Thyme", ":8493"], hotel: ["Saltmarsh", ":8494"] };
  const outside = sent.filter((s) => s.who !== "tour_desk");
  assert.equal(new Set(outside.map((s) => s.who)).size, 8, "four desks and four companies spoke");
  for (const s of outside) {
    const own = s.who.replace("partner:", "").replace("_desk", "");
    for (const word of ["Adeyemi", "Lindqvist", "ZQ 418", "birthday", "late", "delay", "landed"]) {
      const seen = s.body.split("\\n").filter((part) => new RegExp(`\\b${word}(ed)?\\b`, "i").test(part));
      assert.deepEqual(seen, [], `${s.who} saw "${word}"`);
    }
    for (const [key, words] of Object.entries(companies)) if (key !== own) for (const word of words) assert.ok(!s.body.includes(word), `${s.who} saw ${word}: …${s.body.slice(Math.max(0, s.body.indexOf(word) - 120), s.body.indexOf(word) + 60)}…`);
  }
  for (const s of sent) for (const word of ["Adeyemi", "Lindqvist", "ZQ 418"]) assert.ok(!s.body.includes(word), `${s.who} saw ${word}`);
  // The exact times travel as data: no model request outside a company's own run holds them.
  report.modelCalls = sent.length;

  const first = await day(page);
  report.after = await page.run('document.querySelector("#headline").textContent');
  await page.run("scrollTo(0, 0)");
  await page.shot(join(shots, "story3_new_day.png"));

  const confirm = async (label, port, press) => {
    await click(page, `[...document.querySelectorAll("#day button.main")].find((b) => b.getAttribute("aria-label").includes(${JSON.stringify(label)}))`);
    const { page: win, target } = await chrome.popup(`:${port}/change.html`);
    if (press) {
      await win.until('!document.querySelector("#buttons").hidden', `${label} window`);
      if (press === true) await click(win, 'document.querySelector("#yes")');
    }
    return { win, target };
  };
  const coach = await confirm("Brindle", 8491, "look");
  await coach.win.shot(join(shots, "story4_company_window.png"));
  assert.equal((await day(page)).bookings[0].state, "needs the guide's OK", "opening the window changes nothing");
  await click(coach.win, 'document.querySelector("#yes")');
  await page.until('document.querySelector(".stop-coach").classList.contains("done")', "coach confirmed");
  await chrome.closeTarget(coach.target);

  // Someone at the restaurant gives the group's new time away, on the restaurant's own page.
  const wanted = first.bookings[2].now;
  const staff = await chrome.open("http://localhost:8493/");
  // The profile is kept between runs, and so are the staff's marks: start from a clean book.
  await staff.until('document.querySelectorAll("#times li").length > 0', "the book");
  await staff.run(`document.querySelectorAll('[aria-label^="Free again"]').forEach((b) => b.click())`);
  await staff.until(`!!document.querySelector('[aria-label="Mark as taken: ${wanted}"]')`, "restaurant's book");
  await staff.run(`document.querySelector('[aria-label="Mark as taken: ${wanted}"]').click()`);
  const table = await confirm("Tern", 8493, false);
  await table.win.until('/not possible/.test(document.querySelector("#title").textContent)', "the restaurant says no");
  await table.win.shot(join(shots, "story5_a_no.png"));
  await page.until('!document.querySelector("#news").hidden', "the page planned again");
  await chrome.closeTarget(table.target);
  const second = await day(page);
  await page.run('document.querySelector("#day-title").scrollIntoView()');
  await page.shot(join(shots, "story6_planned_again.png"));
  assert.notEqual(second.bookings[2].now, wanted, "the plan no longer uses the refused time");
  assert.equal(second.bookings[0].now, first.bookings[0].now, "the confirmed coach did not move");
  assert.equal(second.bookings[0].state, "confirmed");
  assert.equal(second.noDayFits, false);
  report.no = { wanted, now: second.bookings[2].now, news: await page.run('document.querySelector("#news").innerText') };

  // Confirm whatever is still open, in the order of the page.
  const port = { "Alder Harbour Museum": 8492, "Tern & Thyme": 8493, "Hotel Saltmarsh": 8494 };
  for (let i = 0; i < 4; i += 1) {
    const open = (await day(page)).bookings.find((b) => b.state === "needs the guide's OK");
    if (!open) break;
    const { target } = await confirm(open.company, port[open.company], true);
    await page.until(`import("/js/page.js").then(({ App }) => App.day.read().bookings.find((b) => b.company === ${JSON.stringify(open.company)}).state === "confirmed")`, `${open.company} confirmed`);
    await chrome.closeTarget(target);
  }
  const last = await day(page);
  // Without the question about two halves the museum is out of today's plan.
  assert.ok(last.bookings.every((b) => ["confirmed", "stays as booked", "dropped today"].includes(b.state)), JSON.stringify(last.bookings.map((b) => b.state)));
  assert.ok(last.bookings.filter((b) => b.state === "dropped today").every((b) => b.company === "Alder Harbour Museum"));
  await page.run("scrollTo(0, 0)");
  await page.shot(join(shots, "story7_done.png"));
  report.end = await page.run('document.querySelector("#headline").textContent + " | " + document.querySelector("#summary").textContent');
  report.clicks = clicks;
  report.messages = typed;
  assert.ok(clicks <= 14 && typed <= 4, `${clicks} clicks, ${typed} messages`);
  report.stops = last.day;

  // --- Phone width ---
  report.phone = {};
  for (const [name, url] of [["tour", TOUR], ...["coach", "museum", "restaurant", "hotel"].flatMap((n, i) => [[n, `http://localhost:${PORTS[i]}/`], [`${n} change`, `http://localhost:${PORTS[i]}/change.html`]])]) {
    const phone = await chrome.open("about:blank");
    await phone.send("Emulation.setDeviceMetricsOverride", { width: 375, height: 812, deviceScaleFactor: 2, mobile: true });
    await phone.send("Page.navigate", { url });
    await phone.until("document.readyState === 'complete' && document.querySelector('h1')", name);
    await wait(900);
    report.phone[name] = await phone.run("document.documentElement.scrollWidth - 375");
    if (!name.includes("change")) await phone.shot(join(shots, `story_phone_${name}.png`));
    assert.ok(report.phone[name] <= 0, `${name} is ${report.phone[name]} px too wide`);
  }
  // The finished day on a phone, where rows are fullest.
  await page.send("Emulation.setDeviceMetricsOverride", { width: 375, height: 812, deviceScaleFactor: 2, mobile: true });
  await wait(400);
  assert.ok((await page.run("document.documentElement.scrollWidth")) <= 375, "finished day fits a phone");
  await page.run('document.querySelector("#day-title").scrollIntoView()');
  await page.shot(join(shots, "story_phone_done.png"));
  assert.deepEqual([...page.errors, ...twist.errors, ...no.errors], [], "no page errors");
  console.log(JSON.stringify({ ok: true, ...report }, null, 1));
} finally {
  chrome.stop();
}
