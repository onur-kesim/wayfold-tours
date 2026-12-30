// The page. Its buttons and the agents' actions work on the same Day.
import { Day, KEYS, slotOf } from "./day.js";
import { PARTNERS } from "./partners.js";
import { road, STOPS } from "./planner.js";
import { toClock } from "./clock.js";
import { SharedConsent } from "./shared-consent.js";
import { LINES } from "./scripted.js";
import { Hologram, icon } from "./hologram.js";

const $ = (id) => document.getElementById(id);
const make = (tag, className, text = "") => Object.assign(document.createElement(tag), { className, textContent: text });
const length = (m) => (m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ""}`);
const LABEL = { museum: "Museum visit", walk: "Old town walk", restaurant: "Dinner", hotel: "Hotel check-in", coach: "Coach from the airport" };
const SHORT = { museum: "the museum", walk: "the old town walk", restaurant: "dinner" };
const PLACE = { coach: "Coach", museum: "Museum", walk: "Old town", hotel: "Hotel", restaurant: "Dinner" };
const NUMBER = ["No", "One", "Two", "Three", "Four"];
const listOf = (words) => (words.length < 2 ? words.join("") : `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`);
const capital = (text) => text.charAt(0).toUpperCase() + text.slice(1);

/**
 * A second try for a company whose hidden page did not open in the runtime's ten seconds. The runtime would now ask
 * the guide to open that company's window and wait for a click. A question needs no window, so this opens the same
 * hidden page once more and listens for twenty seconds. After that the company counts as silent.
 */
function secondTry({ url, origin, signal }) {
  return new Promise((resolve, reject) => {
    const frame = Object.assign(document.createElement("iframe"), { hidden: true, title: "Site action bridge", src: url });
    frame.sandbox = "allow-scripts allow-same-origin";
    const end = () => { clearTimeout(timer); removeEventListener("message", hear); signal?.removeEventListener("abort", stop); };
    const stop = () => { end(); frame.remove(); reject(new Error("The company did not answer.")); };
    const hear = (e) => {
      if (e.source !== frame.contentWindow || e.origin !== origin || e.data?.type !== "ready") return;
      end();
      setTimeout(() => frame.remove(), 60000);
      resolve(frame.contentWindow);
    };
    const timer = setTimeout(stop, 20000);
    addEventListener("message", hear);
    signal?.addEventListener("abort", stop, { once: true });
    document.body.append(frame);
  });
}

class Page {
  constructor() {
    this.warm = [];
    this.day = new Day();
  }

  /** Change the day, then draw it. Used by the agents' actions. */
  change(action) {
    const { asked } = this.day;
    const before = this.day.plan();
    const result = action();
    const after = this.day.plan();
    // Say what a new answer or a wish did to the day. A company's no has its own words.
    if (JSON.stringify(before) !== JSON.stringify(after)) this.gain = asked && this.day.asked && before && after ? { text: this.difference(before, after), day: JSON.stringify(after) } : null;
    this.render();
    // A stop that has just come back keeps the picture for a while: it is the news.
    const back = asked && before && after && after.visits.find((v) => !before.visits.some((w) => w.stop === v.stop));
    this.stay = back ? performance.now() + 25000 : 0;
    if (back) this.look(back.stop);
    return result;
  }

  /** What changed between two days, in a few short sentences: the first is the one that matters most. */
  difference(before, after) {
    const list = [];
    const at = (plan, stop) => plan.visits.find((v) => v.stop === stop)?.start;
    const name = (stop) => capital(SHORT[stop] ?? "check-in");
    const stops = ["museum", "restaurant", "walk"];
    for (const stop of stops) if (!before.minutes[stop] && after.minutes[stop]) list.push(`${name(stop)} is back, for ${length(after.minutes[stop])}.`);
    for (const stop of stops) if (before.minutes[stop] && !after.minutes[stop]) list.push(`${name(stop)} is left out.`);
    for (const stop of ["museum", "walk"]) if (before.minutes[stop] && after.minutes[stop] && before.minutes[stop] !== after.minutes[stop]) list.push(`${name(stop)}: ${length(after.minutes[stop])} instead of ${length(before.minutes[stop])}.`);
    for (const stop of ["restaurant", "hotel"]) if (at(before, stop) && at(after, stop) && at(before, stop) !== at(after, stop)) list.push(`${stop === "hotel" ? "Check-in" : name(stop)} moves from ${toClock(at(before, stop))} to ${toClock(at(after, stop))}${after.used[stop].booked ? ", as booked" : ""}.`);
    return list;
  }

  /** Send words through the chat, so one path serves typing, the buttons and the scripted run. */
  async say(text) {
    const { AssistantMount } = await import("../site.js");
    const input = document.querySelector("#ns-input");
    $("message").textContent = "";
    if (!AssistantMount.engine || !input) return ($("message").textContent = "The assistant could not load, so this page cannot ask for you. Call the companies yourself.");
    if (AssistantMount.needsKey(AssistantMount.engine)) {
      $("message").textContent = "The assistant needs an AI provider key: add one in AI model settings below the chat. Or press “Try the demo, no key”.";
      return this.talk(true);
    }
    input.value = text;
    input.dispatchEvent(new Event("input", { bubbles: true }));
    this.talk(true);
    document.querySelector("#ns-send").click();
  }

  /** Open or close the assistant's panel. The picture moves over to make room. */
  talk(open) {
    document.body.classList.toggle("talking", open);
    this.picture?.yield(open);
    if (!open) $("message").textContent = "";
    $("talk").setAttribute("aria-expanded", String(open));
    const [wide, high] = [innerWidth, innerHeight];
    this.picture?.shift(open && wide > high * 0.85 && wide >= 900 ? ($("dock").offsetWidth / wide) * 10.6 * (wide / high) : 0);
  }

  ask() {
    return this.say(`We land at ${toClock(this.day.landing)}. Ask all four companies what they can still do today.`);
  }

  /** Play the assistant's part from a script: no key and no AI. Everything else is the real thing. */
  async scripted(text) {
    const [{ AssistantMount }, { ScriptedRun }] = await Promise.all([import("../site.js"), import("./scripted.js")]);
    if (!AssistantMount.engine) return ($("message").textContent = "The assistant could not load, so the scripted run cannot start.");
    ScriptedRun.start(AssistantMount.engine);
    this.isScripted = true;
    $("assistant-status").textContent = "Scripted run: a script plays the assistant’s part. No AI model is used.";
    // The first chat bubble asks for a key. In the scripted run it says what the assistant does instead.
    AssistantMount.greet();
    this.render();
    return this.say(text === "wish" ? LINES.wish : text === "halves" ? LINES.halves : `We land at ${toClock(this.day.landing)}. ${LINES.ask}`);
  }

  /** Open one company's own window for one change, and take its answer. */
  confirm(key) {
    const request = this.day.change(key);
    if (!request) return;
    const url = new URL(PARTNERS[key].change);
    const win = window.open(url, `change-${key}`, "popup,width=640,height=640");
    if (!win) return ($("message").textContent = `Your browser blocked the window of ${PARTNERS[key].name}. Allow pop-ups for this page and try again.`);
    const id = crypto.randomUUID();
    const hear = (event) => {
      if (event.source !== win || event.origin !== url.origin) return;
      if (event.data?.type === "change-ready") win.postMessage({ type: "change-request", id, request }, url.origin);
      if (event.data?.type === "change-result" && event.data.id === id) {
        window.removeEventListener("message", hear);
        // The guide may have changed the day while the window was open.
        const still = JSON.stringify(this.day.change(key)) === JSON.stringify(request);
        const outcome = still || event.data.result?.ok ? this.day.takeResult(key, request, event.data.result) : "kept";
        this.render();
        $("message").textContent = outcome === "kept" ? `Nothing changed at ${PARTNERS[key].name}.`
          : outcome === "too late" ? `${PARTNERS[key].name} confirmed ${request.start}, but the landing time changed while its window was open and the group cannot be there by then. This page did not take it. Call them to undo it.`
          : outcome === "mismatch" ? `${PARTNERS[key].name}’s window confirmed something other than the ${request.start} you agreed to. Nothing changed on this page. Call them before you rely on it.` : "";
      }
    };
    // One listener for each company: a second window for the same company replaces the first.
    this.hearing ??= new Map();
    if (this.hearing.has(key)) window.removeEventListener("message", this.hearing.get(key));
    this.hearing.set(key, hear);
    window.addEventListener("message", hear);
  }

  headline(plan) {
    const { day } = this;
    if (!plan) {
      const n = day.broken().length;
      const inTheWay = day.wishesInTheWay();
      if (inTheWay.length) return ["No day fits", inTheWay[0] === "all of them together" ? "These wishes leave no day. Remove them one at a time until a day fits." : `Without “${inTheWay.join("” or without “")}”, a day fits. Remove a wish and the page plans again.`];
      const silent = day.silent().map((key) => PARTNERS[key].name);
      if (silent.length) return ["No day fits", `${capital(listOf(silent))} did not answer, and ${silent.length === 1 ? "its booked time is" : "their booked times are"} too early for this landing. Ask again, or call them.`];
      if (KEYS.some((key) => day.bookings[key].confirmed)) return ["No day fits", "A confirmed time now blocks every order of the day. Press “Open all bookings again” to plan from the start: confirmed times become booked times, and you ask the companies again."];
      if (day.asked) return ["No day fits", `Landing at ${toClock(day.landing)} leaves no order that works. Ask the companies again, or take the group straight to the hotel by taxi.`];
      return day.late ? [`${capital(length(day.late))} late`, `${day.people} people. ${NUMBER[n]} of four bookings missed.`] : ["On time", `${day.people} people. Nothing is missed.`];
    }
    const lost = ["museum", "walk", "restaurant"].filter((stop) => !plan.minutes[stop]);
    const waiting = KEYS.filter((key) => day.change(key)).length;
    const title = `Back by ${toClock(plan.end)}`;
    const without = lost.length ? ` Without ${listOf(lost.map((stop) => SHORT[stop]))}.` : "";
    const fee = plan.fee ? ` Extra fees: ${plan.fee} USD.` : " No extra fees.";
    const change = waiting ? `${NUMBER[waiting]} ${waiting === 1 ? "change needs" : "changes need"} your OK.` : "";
    const silent = day.silent().map((key) => PARTNERS[key].name);
    if (silent.length) return [title, `${capital(listOf(silent))} did not answer, so ${silent.length === 1 ? "its booked time stays" : "their booked times stay"}. ${change}${without}${fee}`];
    return [title, `${change || (day.late ? "Every change is confirmed." : "The day runs as booked.")}${without}${fee}`];
  }

  row(key, time, until, facts, changed) {
    const item = make("li", `stop stop-${key}`);
    if (changed) item.classList.add("changed");
    const clock = make("div", "clock");
    clock.append(make("b", "", time), make("span", "", until));
    const sign = make("span", "sign");
    sign.innerHTML = icon(key === "back" ? "hotel" : key);
    const body = make("div", "body");
    const partner = PARTNERS[key];
    const title = make("h3", "", LABEL[key]);
    body.append(title);
    if (partner) {
      const where = make("p", "where");
      const link = make("a", "", partner.name);
      link.href = partner.home;
      link.target = "_blank";
      link.rel = "noopener";
      where.append(link);
      body.append(where);
    }
    for (const fact of facts) body.append(make("p", "fact", fact));
    item.append(clock, sign, body);
    return item;
  }

  status(key, item) {
    const { day } = this;
    const booking = day.bookings[key];
    const box = make("div", "state");
    const request = day.change(key);
    if (booking.confirmed) {
      item.classList.add("done");
      box.append(make("p", "tag", "Confirmed"), make("p", "small", booking.byPhone ? "By phone, no receipt" : `Receipt ${booking.receipt}`));
      if (booking.byPhone) box.append(this.takeBack(key));
      if (booking.earlier.length) box.append(make("p", "small", `Earlier: ${booking.earlier.join(", ")}`));
    } else if (request) {
      item.classList.add("open");
      const ok = make("button", "main", "Confirm on their site");
      ok.type = "button";
      ok.setAttribute("aria-label", `Confirm ${request.start} with ${PARTNERS[key].name}, in its own window`);
      ok.onclick = () => this.confirm(key);
      const yes = make("button", "quiet", "They said yes by phone");
      yes.type = "button";
      yes.setAttribute("aria-label", `${PARTNERS[key].name} said yes to ${request.start} by phone`);
      yes.onclick = () => this.change(() => day.yesByPhone(key, request));
      const no = make("button", "quiet", "They said no by phone");
      no.type = "button";
      no.setAttribute("aria-label", `${PARTNERS[key].name} said no to ${request.start}`);
      no.onclick = () => this.change(() => day.refuse(key, request));
      box.append(ok, yes, no);
      if (day.phoned(key)) box.append(this.takeBack(key));
    } else {
      box.append(make("p", "tag plain", ["none", "rejected"].includes(booking.answer) ? "No answer: as booked" : "As booked"));
      if (day.phoned(key)) box.append(make("p", "small", "By phone, no receipt"), this.takeBack(key));
    }
    item.append(box);
  }

  /** The button that takes back a yes by phone. */
  takeBack(key) {
    const undo = make("button", "quiet", "Take it back");
    undo.type = "button";
    undo.setAttribute("aria-label", `Take back the yes by phone from ${PARTNERS[key].name}`);
    undo.onclick = () => this.change(() => this.day.undoPhone(key));
    return undo;
  }

  /** What happens if the company says no: the best day without that time. */
  planB(key, used) {
    const { start } = used;
    const other = this.day.plan({ key, slot: slotOf(used) });
    if (!other) return "If they say no, no day fits any more.";
    const now = this.day.plan();
    const lost = ["museum", "walk", "restaurant"].filter((stop) => now.minutes[stop] && !other.minutes[stop]);
    if (lost.length) return `If they say no: ${listOf(lost.map((stop) => SHORT[stop]))} ${lost.length === 1 ? "is" : "are"} lost.`;
    if (!other.used[key] || other.used[key].start === start) return "";
    if (other.used[key].booked) return `If they say no: keep ${toClock(other.used[key].start)}, as booked.`;
    const fee = other.fee - now.fee;
    return `If they say no: ${toClock(other.used[key].start)}${fee > 0 ? ` for ${fee} USD more` : ""}.`;
  }

  /** The four companies: each is its own site, and this says where each one stands. */
  companies() {
    const { day } = this;
    const plan = day.plan();
    return KEYS.map((key) => {
      const b = day.bookings[key];
      const waits = Boolean(day.change(key));
      const state = b.confirmed ? ["Confirmed", "done"] : b.answer === "none" ? ["No answer", "bad"] : b.answer === "rejected" ? ["Answer not usable", "bad"]
        : b.answer === "answered" ? (waits ? ["Answered: needs your OK", "ok"] : plan && !plan.used[key] ? [`Left out today. Its old booking still stands${day.phoned(key) ? ", agreed by phone, no receipt" : ""}.`, "bad"] : ["Answered: no change needed", "ok"]) : ["Not asked yet", ""];
      const item = make("li", `company ${state[1]}`);
      const link = make("a", "", "See its staff view ↗");
      link.href = PARTNERS[key].home;
      link.target = "_blank";
      link.rel = "noopener";
      link.setAttribute("aria-label", `See the staff view of ${PARTNERS[key].name}: its own site, in a new tab`);
      item.classList.add(`site-${key}`);
      const sign = make("span", "sign");
      sign.innerHTML = icon(key);
      item.append(sign, make("b", "", PARTNERS[key].name), make("span", "host", new URL(PARTNERS[key].home).host), make("span", "state-word", state[0]), link);
      // A stop that is left out has no line in the day, so its yes by phone is taken back here.
      if (plan && !plan.used[key] && day.phoned(key)) item.append(this.takeBack(key));
      return item;
    });
  }

  /** The stops as the picture shows them: today's plan, or before there is one, the day as it was booked. */
  stops(plan) {
    const { day } = this;
    if (!this.booked) {
      // The day as it was booked: the same planner, with the flight on time.
      const onTime = new Day(day.date);
      onTime.setLanding("10:40");
      this.booked = onTime.plan();
    }
    const now = plan ?? this.booked;
    const broken = new Set(day.broken());
    const state = (key) => (!plan ? (broken.has(key) ? "missed" : "booked") : KEYS.includes(key) && day.change(key) ? "open" : "ok");
    return [{ stop: "coach", start: now.used.coach.start, end: now.used.coach.start }, ...now.visits]
      .map(({ stop, start, end }) => ({ stop, start, end, parts: plan?.used[stop]?.parts ?? null, state: state(stop) }));
  }

  /** Draw the picture: the dial with every stop, its time, and one stop big in the middle. */
  scene(plan) {
    const stops = (this.shown = this.stops(plan));
    this.tags ??= new Map();
    for (const [stop, tag] of this.tags) if (!stops.some((s) => s.stop === stop)) { tag.remove(); this.tags.delete(stop); }
    for (const s of stops) {
      let tag = this.tags.get(s.stop);
      if (!tag) {
        tag = make("button", "tag");
        tag.type = "button";
        this.tags.set(s.stop, tag);
      }
      const time = toClock(s.start);
      if (tag.textContent !== time) tag.textContent = time;
      tag.className = `tag ${s.state}`;
      tag.setAttribute("aria-label", `${PLACE[s.stop]}, ${time}: ${{ missed: "missed", booked: "as booked", open: "needs your OK, press to confirm", ok: "set" }[s.state]}`);
      tag.onclick = () => { if (s.state === "open") this.confirm(s.stop); else { this.still = true; this.look(s.stop); } };
      if (tag.parentNode !== $("tags")) $("tags").append(tag);
    }
    this.picture?.setStops(stops);
    const sign = stops.map((s) => `${s.stop}${s.start}`).join();
    const now = stops.find((s) => s.stop === this.at);
    if (sign !== this.sign || !now) {
      this.sign = sign;
      this.still = false;
      // A new day is shown from its start; a day that broke, at the first stop that was missed after the coach.
      const missed = stops.filter((s) => s.state === "missed");
      const other = plan && Object.entries(plan.used).find(([key, used]) => used.way && !this.day.bookings[key].confirmed)?.[0];
      this.look(other ?? (missed.at(-1) ?? stops[0]).stop);
    } else this.look(this.at);
  }

  look(stop) {
    const s = this.shown.find((x) => x.stop === stop) ?? this.shown[0];
    this.at = s.stop;
    this.lookedAt = performance.now();
    this.picture?.show(s.stop, s.state === "missed");
    if (!this.picture?.ready) $("flat").innerHTML = icon(s.stop);
    const when = $("when");
    when.className = `when ${s.state}`;
    when.children[0].textContent = s.parts ? s.parts.map((p) => p.start).join(" + ") : toClock(s.start);
    when.children[1].textContent = PARTNERS[s.stop]?.name ?? PLACE[s.stop];
    for (const [name, tag] of this.tags) tag.classList.toggle("now", name === s.stop);
  }

  wishes() {
    return this.day.wishList().map((wish) => {
      const item = make("li", "chip", wish.text);
      const remove = make("button", "", "×");
      remove.type = "button";
      remove.setAttribute("aria-label", `Remove the wish: ${wish.text}`);
      remove.onclick = () => this.change(() => this.day.removeWish(wish.id));
      item.append(remove);
      return item;
    });
  }

  /** Up to three days to choose from, each with what it keeps, when it ends and what it costs. */
  options() {
    const choices = this.day.choices();
    if (choices.length < 2) return [];
    return choices.map((c) => {
      const button = make("button", "option");
      button.type = "button";
      button.setAttribute("aria-pressed", String(c.chosen));
      const kept = ["museum", "walk", "restaurant"].filter((stop) => c.plan.minutes[stop]).map((stop) => (stop === "restaurant" ? "dinner" : `${stop} ${length(c.plan.minutes[stop])}`));
      const lost = ["museum", "walk", "restaurant"].filter((stop) => !c.plan.minutes[stop]).map((stop) => SHORT[stop]);
      button.append(make("b", "", c.name), make("span", "", `${capital(listOf(kept)) || "Hotel only"}${lost.length ? `, without ${listOf(lost)}` : ""}. Back ${toClock(c.plan.end)}. ${c.plan.changes} ${c.plan.changes === 1 ? "change" : "changes"} to confirm. ${c.plan.waiting ? `${capital(length(c.plan.waiting))} of waiting. ` : "No waiting. "}${c.plan.fee ? `${c.plan.fee} USD in fees.` : "No fees."}`));
      button.onclick = () => this.change(() => this.day.choose(c.goal));
      return button;
    });
  }

  render() {
    const { day } = this;
    const plan = day.plan();
    const [title, summary] = this.headline(plan);
    $("headline").textContent = title;
    $("summary").textContent = summary;
    // One polite announcement for screen readers, only when the words change. A company's no comes first.
    const spoken = `${day.news ? `${day.news.name} said no to ${day.news.start}. ` : ""}${title}. ${summary}`;
    if ($("said").textContent !== spoken) $("said").textContent = spoken;
    $("landing").value = toClock(day.landing);
    $("people").textContent = day.people;
    $("ask").textContent = day.asked ? "Ask them again" : "Ask the four companies";
    // Without a key the scripted run is the button that works, so it is the filled one.
    const keyless = !this.isScripted && !day.asked && Boolean(this.needsKey?.());
    $("ask").classList.toggle("main", (!day.asked || !plan) && !keyless);
    $("demo").classList.toggle("main", keyless);
    const next = this.stops(plan).find((s) => s.state === "open");
    // The same button stands on the picture and under the chat, so it is never behind the open panel.
    for (const id of ["next", "dock-next"]) {
      $(id).hidden = !next;
      if (!next) continue;
      $(id).textContent = `Confirm ${PLACE[next.stop].toLowerCase()} ${toClock(next.start)}`;
      $(id).onclick = () => this.confirm(next.stop);
    }
    $("companies").replaceChildren(...this.companies());
    const wishes = this.wishes();
    $("wishes").replaceChildren(...wishes);
    $("wishes").hidden = !wishes.length;
    const options = this.options();
    $("options").replaceChildren(...options);
    $("options").hidden = !options.length;
    $("scripted").hidden = !this.isScripted;
    $("start-again").hidden = Boolean(plan) || !KEYS.some((key) => day.bookings[key].confirmed);
    const out = (plan?.leftOut ?? []).map((key) => `${PARTNERS[key].name} is confirmed for ${toClock(day.bookings[key].confirmed.start)}, but that no longer fits the day. It is left out. Call them to cancel, or press “Open all bookings again”.`);
    $("left-out").textContent = out.join(" ");
    $("left-out").hidden = !out.length;
    if (out.length) $("start-again").hidden = false;
    $("demo").hidden = $("demo-note").hidden = Boolean(this.isScripted) || day.asked;
    $("dock-see").hidden = !plan;
    for (const button of document.querySelectorAll(".ask-halves")) {
      button.hidden = !day.asked || Boolean(day.bookings.museum.confirmed) || day.options("museum").some((o) => o.way === "two halves");
      button.textContent = !plan?.minutes.museum ? "Save the museum: two halves?" : "More museum time: two halves?";
    }
    // One suggestion at a time: the museum question first, then the wish.
    $("demo-wish").hidden = !day.asked || day.wishList().length > 0 || !$("demo-halves").hidden;
    $("demo-type").hidden = !day.asked || !$("demo-wish").hidden;
    $("scripted-next").textContent = !day.asked ? "Read the card, then allow the four questions." : day.wishList().length ? "Remove a wish, or confirm a change." : next ? `Press “Confirm ${PLACE[next.stop].toLowerCase()} ${toClock(next.start)}”, or type a wish.` : "Every change is confirmed.";
    const changed = new Set(day.news?.changed ?? []);
    const rows = [];
    if (plan) {
      const add = (key, start, end, facts) => {
        const item = this.row(key, toClock(start), end, facts, changed.has(key));
        if (PARTNERS[key]) this.status(key, item);
        rows.push(item);
      };
      const facts = (key, used) => {
        const was = day.bookings[key].booked.start;
        const list = [];
        if (used.start !== was) list.push(`Was ${toClock(was)}.${used.fee ? ` Fee ${used.fee} USD.` : ""}`);
        if (used.parts) list.push(`In two halves: ${used.parts[0].people} people at ${used.parts[0].start}, ${used.parts[1].people} at ${used.parts[1].start}.`);
        if (used.way === "after hours") list.push(`After hours: their staff stay on until ${toClock(used.until)}.`);
        if (!day.bookings[key].confirmed && day.bookings[key].earlier.length) list.push(`Open again. Earlier receipt: ${day.bookings[key].earlier.join(", ")}.`);
        if (day.change(key) && day.phoned(key)) list.push("The time before was agreed by phone, no receipt.");
        if (day.change(key)) list.push(this.planB(key, used));
        return list.filter(Boolean);
      };
      const { coach } = plan.used;
      add("coach", coach.start, `driver until ${toClock(coach.until)}`, facts("coach", coach));
      let place = "airport";
      for (const visit of plan.visits) {
        rows.push(make("li", "road", `${road(place, visit.stop)} min by coach`));
        const planned = STOPS[visit.stop];
        const minutes = visit.end - visit.start - visit.lead;
        const list = plan.used[visit.stop] ? facts(visit.stop, plan.used[visit.stop]) : [];
        if (minutes < planned.max) list.unshift(`${length(minutes)} instead of ${length(planned.max)}.`);
        add(visit.stop, visit.start, `to ${toClock(visit.end)}`, list);
        place = visit.stop;
      }
      if (place !== "hotel") {
        rows.push(make("li", "road", `${road(place, "hotel")} min by coach`));
        rows.push(this.row("back", toClock(plan.end), "", [], false));
        rows.at(-1).querySelector("h3").textContent = "Back at the hotel";
      }
      const lost = Object.keys(STOPS).filter((stop) => !plan.minutes[stop]);
      $("dropped").textContent = lost.length ? [`Not today: ${listOf(lost.map((stop) => SHORT[stop]))}.`, ...lost.map((stop) => day.whyNot(stop)).filter(Boolean)].join(" ") : "";
    } else {
      const broken = new Set(day.broken());
      for (const key of ["coach", "museum", "hotel", "restaurant"]) {
        const { start, until } = day.bookings[key].confirmed ?? day.bookings[key].booked;
        const item = this.row(key, toClock(start), "as booked", [broken.has(key) ? `The group can be there from ${toClock(day.earliest(key))}.` : ""].filter(Boolean), false);
        item.classList.add(broken.has(key) ? "missed" : "fits");
        const box = make("div", "state");
        box.append(make("p", broken.has(key) ? "tag bad" : "tag plain", broken.has(key) ? "Missed" : "Still possible"));
        if (day.phoned(key)) box.append(make("p", "small", "By phone, no receipt"), this.takeBack(key));
        item.append(box);
        rows.push(item);
      }
      $("dropped").textContent = "";
    }
    $("day").replaceChildren(...rows);
    this.showRecord();
    this.scene(plan);
    const gain = !day.news && this.gain?.day === JSON.stringify(plan) && this.gain.text.length ? this.gain.text : null;
    $("news").hidden = !day.news && !gain;
    if (gain) $("news").replaceChildren(make("b", "", gain[0]), ` ${gain.slice(1).join(" ")}`);
    if (day.news) {
      const { name, start, reason, changed: list } = day.news;
      // The company wrote the reason. It is shown as plain text and never given to the assistant.
      const names = list.map((key) => (key === "coach" ? "the coach" : SHORT[key] ?? "the hotel check-in"));
      $("news").replaceChildren(make("b", "", `${name} said no to ${start}.`), ` ${reason ? `“${reason}” ` : ""}${plan ? (names.length ? `New plan: ${listOf(names)} changed. Confirmed times stay.` : "The rest of the day stays the same.") : "No day fits with what is left. Ask the companies again."}`);
    }
  }

  /** Who was asked, what they said, what it costs and how it was agreed. */
  showRecord() {
    // What was agreed or refused comes first, then the questions and the answers that led to it.
    const all = this.day.record();
    const record = [...all.filter((line) => line.agreed), ...all.filter((line) => !line.agreed)];
    $("record").hidden = !record.length; $("record-said").textContent = "";
    $("record-list").replaceChildren(...record.map(({ at, name, text, agreed }) => { const item = make("li", agreed ? "agreed" : ""); item.append(make("b", "", at), ` ${name}: ${text}`); return item; }));
  }

  start() {
    SharedConsent.source = () => this.day.questions();
    // Only a company the guide agreed to ask can later count as silent.
    SharedConsent.onAllow = (hosts, text) => {
      for (const key of KEYS) if (hosts.includes(new URL(PARTNERS[key].url).host)) {
        this.day.noteAsked(key, text);
        this.showRecord();
        // The runtime opens each company's hidden page twice in a message. One that stays open until the message
        // ends lets the browser start that company's page once, which matters on a slow computer.
        const frame = Object.assign(document.createElement("iframe"), { hidden: true, title: "Site action bridge", src: new URL("bridge/action-bridge.html", PARTNERS[key].url).href });
        frame.sandbox = "allow-scripts allow-same-origin";
        this.warm.push(frame);
        document.body.append(frame);
      }
      this.picture?.burst();
    };
    // A yes or a no covers the requests of one message. Each message to the assistant, however it is
    // sent, starts and ends with none.
    import("../site.js").then(({ AssistantMount }) => {
      const engine = AssistantMount.engine;
      if (!engine) return;
      this.needsKey = () => AssistantMount.needsKey(engine);
      this.render();
      // The runtime gives each message 90 seconds. When a slow model runs out of them, say what to do next.
      let before = JSON.stringify(this.day.plan());
      const chat = document.querySelector("#ns-msgs");
      if (chat) new MutationObserver(() => {
        if (/did not finish within the 90 seconds/.test(chat.lastElementChild?.textContent ?? "")) $("message").textContent = JSON.stringify(this.day.plan()) === before
          ? "The AI model was too slow for that message, and nothing changed. Ask again, or choose a faster model in AI model settings."
          : "The new day is on the page. The AI model was too slow to finish its own summary.";
      }).observe(chat, { childList: true, subtree: true });
      // The newest words stay in sight, above the buttons. A card taller than the panel shows its beginning.
      if (chat) new MutationObserver(() => {
        const newest = chat.lastElementChild;
        if (newest && document.body.classList.contains("talking")) newest.scrollIntoView({ block: newest.offsetHeight > innerHeight - 200 ? "start" : "end" });
      }).observe(chat, { childList: true });
      const transport = import("../runtime/action-transport.js");
      const runTurn = engine.runTurn.bind(engine);
      let running = 0;
      engine.runTurn = async (...args) => {
        if (!running) { SharedConsent.granted.clear(); before = JSON.stringify(this.day.plan()); $("message").textContent = ""; }
        running += 1;
        SharedConsent.inMessage = true;
        (await transport).setActionWindowPrompt(secondTry);
        try { return await runTurn(...args); } finally {
          running -= 1;
          if (!running) { for (const frame of this.warm.splice(0)) frame.remove(); SharedConsent.inMessage = false; SharedConsent.granted.clear(); }
        }
      };
    });
    // The bar under the chat grows and shrinks with its buttons. The chat makes room for it, so it never covers the typing box.
    const bar = document.querySelector(".dock .try");
    new ResizeObserver(() => {
      $("dock").style.setProperty("--bar", `${bar.offsetHeight || 68}px`);
      const newest = document.querySelector("#ns-msgs")?.lastElementChild;
      if (newest && document.body.classList.contains("talking")) newest.scrollIntoView({ block: newest.offsetHeight > innerHeight - 200 ? "start" : "end" });
    }).observe(bar);
    $("dock-see").addEventListener("click", () => { this.talk(false); $("talk").focus({ preventScroll: true }); scrollTo(0, 0); });
    $("record-copy").addEventListener("click", async () => {
      const { day } = this;
      const all = day.record();
      const lines = [...all.filter((line) => line.agreed), ...all.filter((line) => !line.agreed)].map(({ at, name, text }) => `${at} ${name}: ${text}`);
      const words = [`Wayfold Tours, ${day.date}, ${day.people} people, landing ${toClock(day.landing)}`, ...lines, "Made-up example: nothing is really booked."].join("\n");
      let done = true;
      try { await navigator.clipboard.writeText(words); } catch { done = false; }
      $("record-said").textContent = done ? "Copied." : "This browser did not allow copying. Select the lines and copy them.";
    });
    $("start-again").addEventListener("click", () => this.change(() => this.day.startAgain()));
    const page = document.documentElement;
    this.picture = new Hologram($("picture"), "museum", {
      dial: true,
      onField: (colour) => page.style.setProperty("--field", colour),
      onLost: () => { page.classList.add("no-hologram"); $("flat").innerHTML = icon(this.at); },
      onBack: () => page.classList.remove("no-hologram"),
      onPlace: (stop, x, y) => { const tag = this.tags?.get(stop); if (tag) tag.style.transform = `translate(${Math.round(x)}px,${Math.round(y)}px) translate(-50%,-100%)`; },
    });
    page.classList.toggle("no-hologram", !this.picture.ready);
    $("pause").hidden = Boolean(this.picture.soft);
    this.render();
    // The picture walks through the day by itself, until the guide picks a stop or pauses it.
    setInterval(() => {
      if (this.still || this.holding || performance.now() < (this.stay ?? 0) || this.picture.paused || this.picture.soft || !this.day.plan() || document.hidden || matchMedia("(prefers-reduced-motion: reduce)").matches || performance.now() - this.lookedAt < 3900) return;
      this.look(this.shown[(this.shown.findIndex((s) => s.stop === this.at) + 1) % this.shown.length].stop);
    }, 400);
    $("pause").addEventListener("click", () => {
      const paused = this.picture.pause(!this.picture.paused);
      $("pause").setAttribute("aria-pressed", String(paused));
      $("pause").textContent = paused ? "▶" : "❚❚";
    });
    $("talk").addEventListener("click", () => {
      const open = !document.body.classList.contains("talking");
      this.talk(open);
      if (open) $("dock-close").focus();
    });
    // The dial holds still while somebody points at a time on it or has reached one with the keyboard.
    for (const type of ["pointerenter", "focusin"]) $("tags").addEventListener(type, () => { this.holding = true; }, type === "pointerenter");
    for (const type of ["pointerleave", "focusout"]) $("tags").addEventListener(type, () => { this.holding = false; this.lookedAt = performance.now(); }, type === "pointerleave");
    $("dock-close").addEventListener("click", () => { this.talk(false); $("talk").focus(); });
    addEventListener("keydown", (event) => { if (event.key === "Escape" && document.body.classList.contains("talking")) { this.talk(false); $("talk").focus(); } });
    addEventListener("resize", () => this.talk(document.body.classList.contains("talking")));
    $("form").addEventListener("submit", (event) => event.preventDefault());
    $("landing").addEventListener("change", () => {
      const result = this.change(() => this.day.setLanding($("landing").value));
      $("message").textContent = result.ok ? "" : result.reason;
    });
    $("ask").addEventListener("click", () => this.ask());
    $("demo").addEventListener("click", () => this.scripted("ask"));
    $("demo-wish").addEventListener("click", () => (this.isScripted ? this.scripted("wish") : this.say(LINES.wish)));
    for (const button of document.querySelectorAll(".ask-halves")) button.addEventListener("click", () => (this.isScripted ? this.scripted("halves") : this.say(LINES.halves)));
    $("demo-end").addEventListener("click", () => location.reload());
  }
}

export const App = new Page();
if (globalThis.document?.getElementById("day")) App.start();
