// The delayed day: what was booked, what the companies offer, what is confirmed.
// The page, its buttons and the agents' actions all use this one object.
import { NO_WISHES, planDay, road, STOPS } from "./planner.js";
import { PARTNERS } from "./partners.js";
import { toClock, toMinutes } from "./clock.js";

export const KEYS = ["coach", "museum", "restaurant", "hotel"];
/** Minutes from landing until the group stands at the coach: border, bags, headcount. */
export const OUT_OF_AIRPORT = 60;
const PLANNED_LANDING = 10 * 60 + 40;
const BOOKED = {
  coach: { start: 11 * 60 + 40, until: 21 * 60 + 40 },
  museum: { start: 13 * 60, until: 18 * 60 },
  restaurant: { start: 19 * 60, until: 21 * 60 },
  hotel: { start: 16 * 60, until: 16 * 60 + 30 },
};
const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
/** The names the guide and the assistant use for the stops that can be left out. */
const STOP_OF = { museum: "museum", walk: "walk", dinner: "restaurant" };
const WORD_OF = { museum: "the museum", walk: "the old town walk", restaurant: "dinner" };
/** Minutes between the two halves of a group that a company takes in two parts. */
const HALVES_APART = 30;
/** The other ways of coming that the page can plan with, and the stops where two halves make sense. */
const WAY_NAMES = ["two halves", "after hours"];
const HALVES_AT = ["museum", "restaurant"];
/** One time at one company. The same clock time as a whole group and as another way are two different slots. */
export const slotOf = (offer) => `${offer.start}|${offer.way ?? ""}`;
const GOALS = { best: "Best fit", free: "No extra fees", fewest: "Fewest changes", earlier: "Back earlier" };
const sign = (plan) => `${plan.used.coach.start}-${plan.used.coach.until}|${plan.visits.map((v) => `${v.stop} ${v.start}-${v.end}`).join("|")}`;

export class Day {
  constructor(date = today()) {
    this.date = date;
    this.people = 32;
    this.landing = PLANNED_LANDING + 180;
    this.bookings = Object.fromEntries(KEYS.map((key) => [key, { booked: { ...BOOKED[key], fee: 0, booked: true }, offers: null, answer: null, wasAsked: false, refused: [], confirmed: null, receipt: null, byPhone: false, earlier: [] }]));
    /** What each company was asked, what it said and what was agreed, in order. It lives in this tab only. */
    this.log = [];
    this.news = null;
    this.wishes = { ...NO_WISHES };
    this.goal = "best";
    this.earlier = null;
  }

  get ready() { return this.landing + OUT_OF_AIRPORT; }
  get late() { return this.landing - PLANNED_LANDING; }
  get asked() { return KEYS.some((key) => this.bookings[key].offers); }

  /** When the group could first be at a company's door. */
  earliest(key) { return this.ready + (key === "coach" ? 0 : road("airport", key)); }

  /** The times the planner may use for one company. A confirmed time is the only one left. */
  options(key) {
    const b = this.bookings[key];
    if (b.confirmed) return [b.confirmed];
    const offers = (b.offers ?? []).filter((o) => o.way || o.start !== b.booked.start);
    // A no to a whole-group time also rules out two halves with a half at that time.
    const gone = (o) => b.refused.includes(slotOf(o)) || (o.way && b.refused.includes(`${o.start}|`)) || (o.parts ?? []).some((part) => b.refused.includes(`${toMinutes(part.start)}|`));
    return [b.booked, ...offers].filter((o) => !gone(o));
  }

  /** The best day for one goal: the best fit, no fees, the fewest changes, or back earlier. */
  solve(goal, without = null) {
    const offers = Object.fromEntries(KEYS.map((key) => [key, this.options(key).filter((o) => !(without?.key === key && slotOf(o) === without.slot))]));
    // The page asks for the same plan many times while it draws.
    const run = (wishes, perChange = 0) => {
      const asked = JSON.stringify([this.ready, offers, wishes, perChange]);
      this.plans ??= new Map();
      if (!this.plans.has(asked)) {
        if (this.plans.size > 200) this.plans.clear();
        this.plans.set(asked, planDay(offers, this.ready, wishes, perChange));
      }
      return this.plans.get(asked);
    };
    // A stop that is confirmed with its company stays in the day, whatever the option or the wish.
    const held = ["museum", "restaurant"].filter((key) => this.bookings[key].confirmed);
    let w = { ...this.wishes, keep: [...new Set([...this.wishes.keep, ...held])] };
    let best = run(w);
    // When the wishes are what stands in the way, no confirmed stop is left out: the page names the wish instead.
    if (!best && held.length && run({ ...NO_WISHES, keep: held })) return null;
    if (!best && held.length) {
      // No day holds every confirmed stop. Rather than no day at all, plan without one of them,
      // and say so: the guide has to call that company.
      for (const out of [["museum"], ["restaurant"], ["museum", "restaurant"]].filter((list) => list.every((key) => held.includes(key)))) {
        const lighter = { ...this.wishes, keep: [...new Set([...this.wishes.keep, ...held.filter((key) => !out.includes(key))])], skip: [...new Set([...this.wishes.skip, ...out])] };
        const plan = run(lighter);
        if (plan) { best = { ...plan, leftOut: out }; w = lighter; break; }
      }
    }
    if (goal === "best" || !best || best.leftOut) return best;
    if (goal === "free") return best.fee ? run({ ...w, maxFee: 0 }) : null;
    if (goal === "fewest") return run(w, 100000);
    // "Back earlier" is fixed when the guide chooses it, so a later yes or no does not move its goal.
    const earlier = this.goal === "earlier" && this.earlier ? this.earlier : this.earlierThan(best);
    return run({ ...w, keep: [...new Set([...w.keep, ...earlier.keep])], backBy: Math.min(w.backBy ?? Infinity, earlier.backBy) });
  }

  earlierThan(best) {
    return { keep: Object.keys(STOPS).filter((stop) => stop !== "hotel" && best.minutes[stop]), backBy: best.end - 30 };
  }

  setGoal(goal) {
    this.earlier = goal === "earlier" ? this.earlierThan(this.solve("best")) : null;
    this.goal = goal;
  }

  /** The day the page shows: the guide's chosen option while it still exists, else the best fit. */
  plan(without = null) {
    return (this.goal === "best" ? null : this.solve(this.goal, without)) ?? this.solve("best", without);
  }

  /** At most three different days to choose from. The first is the best fit. */
  choices() {
    const list = [];
    for (const goal of Object.keys(GOALS)) {
      const plan = this.solve(goal);
      if (plan && !list.some((c) => sign(c.plan) === sign(plan))) list.push({ goal, name: GOALS[goal], plan });
    }
    const now = this.plan();
    return list.slice(0, 3).map((c) => ({ ...c, chosen: Boolean(now) && sign(c.plan) === sign(now) }));
  }

  choose(goal) {
    if (!this.choices().some((c) => c.goal === goal)) return { ok: false, reason: "That option is not on the page now. Read the day again." };
    this.setGoal(goal);
    return this.read();
  }

  /** The wishes as the page shows them, each with the words the guide can check. */
  wishList() {
    const w = this.wishes;
    return [
      ...w.skip.map((stop) => ({ id: `skip:${stop}`, text: `Leave out ${WORD_OF[stop]}` })),
      ...w.keep.map((stop) => ({ id: `keep:${stop}`, text: `Keep ${WORD_OF[stop]}` })),
      ...(w.hotelFirst ? [{ id: "hotelFirst", text: "Hotel first" }] : []),
      ...(w.walkMax !== null ? [{ id: "walkMax", text: `Walk for at most ${w.walkMax} min` }] : []),
      ...(w.museumMin !== null ? [{ id: "museumMin", text: `At least ${w.museumMin} min in the museum` }] : []),
      ...(w.dinnerBy !== null ? [{ id: "dinnerBy", text: `Dinner starts by ${toClock(w.dinnerBy)}` }] : []),
      ...(w.backBy !== null ? [{ id: "backBy", text: `Back at the hotel by ${toClock(w.backBy)}` }] : []),
      ...(w.maxFee !== null ? [{ id: "maxFee", text: w.maxFee ? `Extra fees up to ${w.maxFee} USD` : "No extra fees" }] : []),
    ];
  }

  /** Replace the wishes with what the guide said. Anything unclear is refused, with the reason. */
  setWishes(said = {}) {
    const FIELDS = ["skip", "keep", "back_by", "dinner_by", "max_fee_usd", "hotel_first", "walk_max_min", "museum_min_min"];
    if (said === null || typeof said !== "object" || Array.isArray(said)) return { ok: false, reason: `Give the wishes as fields: ${FIELDS.join(", ")}.` };
    const unknown = Object.keys(said).filter((field) => !FIELDS.includes(field));
    if (unknown.length) return { ok: false, reason: `The page has no wish called ${unknown.slice(0, 3).join(", ")}. It takes: ${FIELDS.join(", ")}.` };
    if (said.hotel_first !== undefined && said.hotel_first !== null && typeof said.hotel_first !== "boolean") return { ok: false, reason: "Give hotel_first as true or false." };
    const names = (list, what) => {
      if (list === undefined || list === null) return [];
      if (!Array.isArray(list) || list.some((n) => !Object.hasOwn(STOP_OF, n))) throw new Error(`${what} takes museum, walk or dinner. The hotel and the coach are always in the day.`);
      return [...new Set(list.map((n) => STOP_OF[n]))];
    };
    const clock = (text, what) => {
      if (text === undefined || text === null || text === "") return null;
      const minutes = toMinutes(text);
      if (minutes === null) throw new Error(`Give ${what} as HH:MM, such as 20:30.`);
      return minutes;
    };
    const minutes = (value, what, low, high) => {
      if (value === undefined || value === null) return null;
      if (!Number.isInteger(value) || value < low || value > high || value % 5) throw new Error(`Give ${what} in minutes, from ${low} to ${high}, in steps of 5.`);
      return value;
    };
    let next;
    try {
      next = {
        skip: names(said.skip, "skip"), keep: names(said.keep, "keep"), backBy: clock(said.back_by, "back_by"), dinnerBy: clock(said.dinner_by, "dinner_by"), hotelFirst: said.hotel_first === true, maxFee: said.max_fee_usd ?? null,
        walkMax: minutes(said.walk_max_min, "walk_max_min", STOPS.walk.min, STOPS.walk.max), museumMin: minutes(said.museum_min_min, "museum_min_min", STOPS.museum.min, STOPS.museum.max),
      };
    } catch (error) {
      return { ok: false, reason: error.message };
    }
    const confirmed = next.skip.filter((stop) => this.bookings[stop]?.confirmed);
    if (confirmed.length) return { ok: false, reason: `${confirmed.map((stop) => WORD_OF[stop]).join(" and ")} ${confirmed.length === 1 ? "is" : "are"} already confirmed with the company, so the page keeps ${confirmed.length === 1 ? "it" : "them"}. To cancel, the guide calls the company.` };
    if (next.maxFee !== null && (!Number.isInteger(next.maxFee) || next.maxFee < 0 || next.maxFee > 5000)) return { ok: false, reason: "Give max_fee_usd as a whole number of dollars, 0 for no extra fees." };
    const both = next.skip.filter((stop) => next.keep.includes(stop) || (stop === "restaurant" && next.dinnerBy !== null) || (stop === "museum" && next.museumMin !== null));
    if (both.length) return { ok: false, reason: `A stop cannot be both kept and left out: ${both.map((stop) => WORD_OF[stop]).join(", ")}.` };
    // The guide's chosen option and the last "no" stay as they are: a wish does not undo them.
    this.wishes = next;
    return this.read();
  }

  /**
   * Add to the wishes, or change some of them. A field that is left out stays as it is.
   * An empty value takes a wish away: [] for skip and keep, "" for a time, null for a number, false for hotel_first.
   */
  mergeWishes(said = {}) {
    if (said === null || typeof said !== "object" || Array.isArray(said)) return this.setWishes(said);
    const w = this.wishes;
    const word = (stop) => (stop === "restaurant" ? "dinner" : stop);
    const now = {
      skip: w.skip.map(word), keep: w.keep.map(word), back_by: w.backBy === null ? "" : toClock(w.backBy), dinner_by: w.dinnerBy === null ? "" : toClock(w.dinnerBy),
      max_fee_usd: w.maxFee, hotel_first: w.hotelFirst, walk_max_min: w.walkMax, museum_min_min: w.museumMin,
    };
    return this.setWishes({ ...now, ...said });
  }

  removeWish(id) {
    const [kind, stop] = id.split(":");
    const w = this.wishes;
    if (kind === "skip" || kind === "keep") this.wishes = { ...w, [kind]: w[kind].filter((s) => s !== stop) };
    else if (Object.hasOwn(NO_WISHES, kind)) this.wishes = { ...w, [kind]: NO_WISHES[kind] };
    this.setGoal("best");
  }

  /** When no day fits: the wishes that stand in the way. Taking one of them away gives a day. */
  wishesInTheWay() {
    if (this.plan() || !this.wishList().length) return [];
    const all = this.wishes;
    const fits = (wishes) => { this.wishes = wishes; const plan = this.solve("best"); this.wishes = all; return Boolean(plan) && !plan.leftOut; };
    const single = this.wishList().filter(({ id }) => {
      const [kind, stop] = id.split(":");
      return fits(stop ? { ...all, [kind]: all[kind].filter((s) => s !== stop) } : { ...all, [kind]: NO_WISHES[kind] });
    });
    if (single.length) return single.map((wish) => wish.text);
    return fits({ ...NO_WISHES }) ? ["all of them together"] : [];
  }

  /** The booked times that the group can no longer make. */
  broken() {
    return KEYS.filter((key) => (this.bookings[key].confirmed ?? this.bookings[key].booked).start < this.earliest(key));
  }

  setLanding(clock) {
    const landing = toMinutes(clock);
    if (landing === null) return { ok: false, reason: "Give the landing time as HH:MM, such as 13:40." };
    if (landing < PLANNED_LANDING) return { ok: false, reason: `The flight was due at ${toClock(PLANNED_LANDING)}. Give a later time.` };
    if (landing !== this.landing) {
      this.landing = landing;
      this.reopen();
      this.news = null;
      this.setGoal("best");
    }
    return this.read();
  }

  /** Forget old answers. A confirmed time becomes the booked time, which can move again. */
  reopen() {
    for (const b of Object.values(this.bookings)) {
      if (b.confirmed) {
        // A yes by phone has no receipt. The new booking keeps the one before it, so the yes can still be taken back.
        b.booked = { ...b.confirmed, booked: true, ...(b.byPhone ? { phonedFrom: b.booked } : {}) };
        // The receipt of a time that is opened again is kept, so the guide can still quote it.
        b.earlier = [...b.earlier, b.receipt].filter(Boolean);
        b.receipt = null;
      }
      Object.assign(b, { offers: null, answer: null, wasAsked: false, refused: [], confirmed: null, byPhone: false });
    }
  }

  /** The guide agreed to send this company a question. Only a company that was asked can later count as silent. */
  noteAsked(key, text = "") {
    if (!this.bookings[key]) return;
    this.bookings[key].wasAsked = true;
    if (text) this.note(key, "asked", { text });
  }

  /** The offers of one company, apart: its plain times and its other ways. */
  offersOf(key) {
    const list = this.bookings[key].offers ?? [];
    // One clock time can come at two prices, such as a driver who stays on for a fee. It is one entry with both.
    const price = (o) => (o.fee ? `${o.fee} USD` : "no fee");
    const words = (offers) => {
      const times = new Map();
      for (const o of offers) {
        const at = o.parts ? o.parts.map((p) => p.start).join(" + ") : toClock(o.start);
        times.set(at, [...(times.get(at) ?? []), o]);
      }
      const all = [...times].map(([at, same]) => (same.length > 1 ? `${at} (${same.map((o) => `${price(o)} until ${toClock(o.until)}`).join(", ")})` : same[0].fee ? `${at} (${price(same[0])})` : at));
      return all.slice(0, 4).join(", ") + (all.length > 4 ? ` and ${all.length - 4} more` : "");
    };
    return { plain: words(list.filter((o) => !o.way)), ...Object.fromEntries(WAY_NAMES.map((way) => [way, words(list.filter((o) => o.way === way))])) };
  }

  /** Why a company's stop is not in today's plan, from its checked times. Null when the guide left it out or nobody asked. */
  whyNot(stop) {
    if (!this.bookings[stop]?.offers || this.wishes.skip.includes(stop)) return null;
    const { plain } = this.offersOf(stop);
    if (!plain) return "It offered no time that is late enough.";
    const all = this.wishes;
    this.wishes = { ...all, keep: [...new Set([...all.keep, stop])] };
    const plan = this.solve("best");
    this.wishes = all;
    return plan && !plan.leftOut ? `It offered ${plain}, but the day is better without it.` : `It offered ${plain}, and that does not fit this day.`;
  }

  /** The record's line for one answer: only what is new in it, from the data the page checked and never the company's words. */
  noteAnswer(key, before, usable, silent) {
    const after = this.offersOf(key);
    const fresh = Object.keys(after).filter((part) => after[part] !== before[part]);
    const text = silent ? "no answer." : !usable ? "an answer the page could not use."
      : !fresh.length ? (Object.values(after).some(Boolean) ? "nothing new." : "no time that fits.")
      : `${fresh.map((part) => (after[part] ? `${part === "plain" ? "" : `${part}: `}${after[part]}` : `${part === "plain" ? "its plain times" : part}: not any more`)).join("; ")}.`;
    this.note(key, "answered", { text });
  }

  /** The landing time, set by the assistant. Once a change is confirmed, only the guide moves it, on the page. */
  setLandingByAssistant(clock) {
    if (KEYS.some((key) => this.bookings[key].confirmed)) return { ok: false, reason: "A change is already confirmed with a company, so the assistant cannot move the landing time. The guide can change it in the field at the top of the page." };
    return this.setLanding(clock);
  }

  /** Open every booking again, also the confirmed ones, which become the booked times. The guide's way out when no day fits. */
  startAgain() {
    this.reopen();
    this.news = null;
    this.setGoal("best");
  }

  /** The exact words for each company: a date, a number of people and a time. Nothing else. */
  questions() {
    return KEYS.filter((key) => !this.bookings[key].confirmed).map((key) => {
      const p = PARTNERS[key];
      return { key, name: p.name, host: new URL(p.url).host, link: p.home, earliest: toClock(this.earliest(key)), text: `${this.people} people, ${this.date}: which ${p.thing} times can you offer from ${toClock(this.earliest(key))}, until when, and at what fee?` };
    });
  }

  /** One offered time, checked: real clock times in order, and a fee that is a whole number. Null when it is not. */
  offerFrom(t) {
    const offer = { start: toMinutes(t?.start), until: toMinutes(t?.until), fee: t?.feeUsd };
    if (offer.start === null || offer.until === null || offer.until <= offer.start) return null;
    if (!Number.isInteger(offer.fee) || offer.fee < 0 || offer.fee > 5000) return null;
    return offer;
  }

  /** Take one company's answer about its plain times. It comes from another site, so every field is checked. */
  takeAnswer(key, answer) {
    const from = this.earliest(key);
    if (answer?.ok !== true || answer.date !== this.date || answer.people !== this.people || !Array.isArray(answer.times)) return false;
    const offers = [];
    for (const t of answer.times.slice(0, 40)) {
      const offer = this.offerFrom(t);
      if (!offer) return false;
      if (offer.start >= from) offers.push(offer);
    }
    // The other ways the company offered before stay beside its plain times.
    const b = this.bookings[key];
    b.offers = [...offers, ...(b.offers ?? []).filter((o) => o.way)];
    return true;
  }

  /**
   * Take one company's answer about other ways of coming: two halves, or a late entry.
   * One field out of place and none of it is used.
   *
   * :return: How many offers the page can now plan with, or null when the answer was not usable.
   */
  takeWays(key, answer) {
    const from = this.earliest(key);
    if (answer?.ok !== true || answer.date !== this.date || answer.people !== this.people || !Array.isArray(answer.ways) || answer.ways.length > WAY_NAMES.length) return null;
    const fresh = [];
    for (const item of answer.ways) {
      if (!WAY_NAMES.includes(item?.way) || !Array.isArray(item.times)) return null;
      for (const t of item.times.slice(0, 12)) {
        const offer = this.offerFrom(t);
        if (!offer) return null;
        offer.way = item.way;
        if (item.way === "two halves") {
          // Two halves: the first at the start, the second half an hour later, about the same size, together the whole group.
          const p = t.parts;
          if (!HALVES_AT.includes(key) || !Array.isArray(p) || p.length !== 2 || !p.every((part) => Number.isInteger(part?.people) && part.people > 0)) return null;
          if (toMinutes(p[0].start) !== offer.start || toMinutes(p[1].start) !== offer.start + HALVES_APART) return null;
          if (p[0].people + p[1].people !== this.people || Math.abs(p[0].people - p[1].people) > 1) return null;
          Object.assign(offer, { lead: HALVES_APART, parts: p.map((part) => ({ start: toClock(toMinutes(part.start)), people: part.people })) });
        } else if (t.parts !== undefined) return null;
        if (offer.start >= from) fresh.push(offer);
      }
    }
    const answered = answer.ways.map((item) => item.way);
    const b = this.bookings[key];
    b.offers = [...(b.offers ?? []).filter((o) => !answered.includes(o.way)), ...fresh];
    return fresh.length;
  }

  /** Put the companies' answers into the plan. A company without a usable answer keeps its booked time. */
  rebuild(answers = {}, ways = {}) {
    const open = KEYS.filter((key) => !this.bookings[key].confirmed);
    const had = Object.fromEntries(open.map((key) => [key, this.offersOf(key)]));
    const taken = open.filter((key) => this.takeAnswer(key, answers[key]));
    // An answer about other ways can add offers, take earlier ones away, or be unusable.
    const other = {};
    const withdrew = [];
    for (const key of open) {
      if ((ways[key] ?? null) === null) continue;
      const slots = () => (this.bookings[key].offers ?? []).filter((o) => o.way).map(slotOf);
      const before = slots();
      other[key] = this.takeWays(key, ways[key]);
      // An offer is taken back only when a time the page had before is gone now.
      const after = slots();
      if (before.some((slot) => !after.includes(slot))) withdrew.push(key);
    }
    const more = open.filter((key) => other[key] > 0);
    // Only a company that was asked can be silent. One that was not asked keeps its state.
    for (const key of open) {
      const b = this.bookings[key];
      if (taken.includes(key) || (b.wasAsked && Number.isInteger(other[key]))) b.answer = "answered";
      // A company that answered before and says nothing usable now keeps its earlier answer: the plan still uses it.
      else if (b.wasAsked && b.answer !== "answered") b.answer = (answers[key] ?? null) === null && (ways[key] ?? null) === null ? "none" : "rejected";
      if (b.wasAsked) this.noteAnswer(key, had[key], taken.includes(key) || Number.isInteger(other[key]), (answers[key] ?? null) === null && (ways[key] ?? null) === null);
      b.wasAsked = false;
    }
    if (!taken.length && !more.length && !withdrew.length) {
      const said = Object.values(other).some((count) => count === 0);
      if (Object.values(other).some((count) => count === null)) return { ok: false, reason: "The company’s answer did not add up, so the page did not use it. The day is unchanged." };
      return { ok: false, reason: said ? "The company offered no other way that fits, so the day is unchanged." : this.silent().length ? "No company gave an answer the page could use. The day is unchanged." : "Nothing was sent to any company, so the day is unchanged." };
    }
    this.news = null;
    return { ...this.read(), answered: taken.map((key) => PARTNERS[key].name), offeredAnotherWay: more.map((key) => ({ company: PARTNERS[key].name, ways: ways[key].ways.filter((item) => item.times.length).map((item) => item.way) })), tookBackAnOffer: withdrew.map((key) => PARTNERS[key].name) };
  }

  /** The companies that were asked and gave no answer the page could use. */
  silent() {
    return KEYS.filter((key) => ["none", "rejected"].includes(this.bookings[key].answer) && !this.bookings[key].confirmed);
  }

  /** What to send to a company's window for the change the plan needs, or null. */
  change(key) {
    const used = this.plan()?.used[key];
    if (!used || used.booked || this.bookings[key].confirmed) return null;
    // from: the earliest the group can be there, so a company that says no can offer what is still of use.
    return { bookingNumber: PARTNERS[key].booking, date: this.date, people: this.people, start: toClock(used.start), until: toClock(used.until), feeUsd: used.fee, from: toClock(this.earliest(key)), ...(used.way ? { way: used.way } : {}), ...(used.parts ? { parts: used.parts } : {}) };
  }

  /** Take the result of a company's window. A no makes a new plan. What is confirmed stays. */
  takeResult(key, request, result) {
    const b = this.bookings[key];
    const sameWay = (result?.way ?? null) === (request.way ?? null) && JSON.stringify(result?.parts ?? null) === JSON.stringify(request.parts ?? null);
    if (result?.ok === true && result.start === request.start && result.until === request.until && result.feeUsd === request.feeUsd && sameWay) {
      // The landing time may have moved while the window was open. A time the group cannot make is not taken.
      if (toMinutes(request.start) < this.earliest(key)) { this.note(key, "not taken", request); return "too late"; }
      this.note(key, "yes", request, "window");
      b.confirmed = { start: toMinutes(request.start), until: toMinutes(request.until), fee: request.feeUsd, booked: true, ...(request.way ? { way: request.way } : {}), ...(request.parts ? { lead: HALVES_APART, parts: request.parts } : {}) };
      b.byPhone = false;
      b.receipt = typeof result.receipt === "string" && result.receipt.trim() ? result.receipt.trim().slice(0, 24) : "none given";
      this.log.at(-1).receipt = b.receipt;
      this.news = null;
      return "confirmed";
    }
    // A yes for another time, until or fee than the guide agreed to is not a yes.
    if (result?.ok === true) { this.note(key, "not taken", request); return "mismatch"; }
    if (result?.said !== "no") return "kept";
    // The company wrote the reason. Quotation marks are taken out, so it cannot close the page's own quote.
    this.refuse(key, request, String(typeof result.reason === "string" ? result.reason : "").replace(/[“”"«»]/g, "").slice(0, 160), "window");
    this.takeAnswer(key, result.fresh);
    this.compareAfterNo();
    return "no";
  }

  /**
   * The guide called the company and it said yes to the change the plan needs. There is no receipt and no check of
   * the company's book: the page takes the guide's word, and says so. No assistant can call this.
   */
  yesByPhone(key, request) {
    if (!request || JSON.stringify(this.change(key)) !== JSON.stringify(request)) return "kept";
    const b = this.bookings[key];
    this.note(key, "yes", request, "phone");
    b.confirmed = { start: toMinutes(request.start), until: toMinutes(request.until), fee: request.feeUsd, booked: true, ...(request.way ? { way: request.way } : {}), ...(request.parts ? { lead: HALVES_APART, parts: request.parts } : {}) };
    b.byPhone = true;
    b.receipt = null;
    this.news = null;
    return "confirmed";
  }

  /** Whether the time that counts now rests on a yes by phone, also after the bookings were opened again. */
  phoned(key) {
    const b = this.bookings[key];
    return b.confirmed ? b.byPhone : Boolean(b.booked.phonedFrom);
  }

  /** Take back a yes by phone, for example after a slip of the finger. A yes with a receipt stays. */
  undoPhone(key) {
    if (!this.phoned(key)) return false;
    const b = this.bookings[key];
    this.note(key, "taken back", { start: toClock((b.confirmed ?? b.booked).start) }, "phone");
    if (!b.confirmed) b.booked = b.booked.phonedFrom;
    b.confirmed = null;
    b.byPhone = false;
    return true;
  }

  /** One line of the record. The hour is the one this computer shows. */
  note(key, what, { start, feeUsd = 0, way, parts, text }, how = "window") {
    const now = new Date();
    this.log.push({ at: toClock(now.getHours() * 60 + now.getMinutes()), key, what, how, was: toClock(this.bookings[key].booked.start), start, feeUsd, way, parts, text, receipt: null });
  }

  /**
   * The record in plain sentences, for the page and for copying. It never holds a text a company wrote, except its
   * receipt. Who agreed is "this desk": the page does not know the name of the person who sits at it.
   */
  record() {
    return this.log.map(({ at, key, what, how, was, start, feeUsd, way, parts, receipt, text: words }) => {
      const { name, thing } = PARTNERS[key];
      if (what === "asked") return { at, name, text: `asked, with this desk’s OK: “${words}”` };
      if (what === "answered") return { at, name, text: `answered: ${words}` };
      const when = parts ? `${parts[0].start} for ${parts[0].people} people and ${parts[1].start} for ${parts[1].people}` : way ? `${start}, ${way}` : start;
      const text = what === "yes" ? `${thing} moved from ${was} to ${when}. ${feeUsd ? `Fee accepted: ${feeUsd} USD.` : "No fee."} ${how === "phone" ? "They said yes by phone, this desk entered it, no receipt." : `This desk confirmed it in their window, receipt ${receipt}.`}`
        : what === "no" ? `no to ${when}, ${how === "phone" ? "by phone" : "in their window"}.`
        : what === "taken back" ? `the yes by phone to ${start} was taken back on this page.`
        : `their window sent a yes for ${start} that this page did not take. Call them.`;
      return { at, name, text, agreed: true };
    });
  }

  /** A company said no to a time, in its window or on the phone. */
  refuse(key, what, reason = "", how = "phone") {
    const { start, way } = typeof what === "string" ? { start: what } : what;
    this.note(key, "no", typeof what === "string" ? { start: what } : what, how);
    this.before = this.plan();
    this.bookings[key].refused.push(`${toMinutes(start)}|${way ?? ""}`);
    this.news = { name: PARTNERS[key].name, start, reason, changed: [] };
    this.compareAfterNo();
  }

  compareAfterNo() {
    const next = this.plan();
    const times = (plan) => Object.fromEntries((plan?.visits ?? []).map((v) => [v.stop, `${v.start}-${v.end}`]));
    const [a, b] = [times(this.before), times(next)];
    this.news.changed = ["museum", "walk", "hotel", "restaurant"].filter((stop) => a[stop] !== b[stop]);
    if (this.before?.used.coach.start !== next?.used.coach.start || this.before?.used.coach.until !== next?.used.coach.until) this.news.changed.push("coach");
  }

  /** What an agent may read. No names, no flight number, no private note, and no text a company wrote. */
  read() {
    const plan = this.plan();
    const state = (key) => (this.bookings[key].confirmed ? (plan?.leftOut?.includes(key) ? "confirmed, but it no longer fits: the guide must call them" : this.bookings[key].byPhone ? "confirmed by phone, says the guide" : "confirmed") : !plan ? (this.phoned(key) ? "open again, agreed by phone, says the guide" : "open") : !plan.used[key] ? "dropped today" : plan.used[key].booked ? (this.phoned(key) ? "stays as agreed by phone, says the guide" : "stays as booked") : "needs the guide's OK");
    return {
      ok: true, date: this.date, people: this.people, landing: toClock(this.landing), lateMinutes: this.late, atTheCoachFrom: toClock(this.ready),
      companiesAsked: this.asked, bookingsThatNoLongerFit: this.broken().map((key) => PARTNERS[key].name),
      day: plan ? {
        coachFrom: toClock(plan.used.coach.start), driverWorksUntil: toClock(plan.used.coach.until), backAtHotel: toClock(plan.end), extraFeesUsd: plan.fee,
        stops: plan.visits.map((v) => ({ stop: v.stop, from: toClock(v.start), to: toClock(v.end) })),
        droppedToday: Object.keys(STOPS).filter((stop) => !plan.minutes[stop]),
      } : null,
      noDayFits: !plan,
      confirmedButLeftOut: (plan?.leftOut ?? []).map((key) => PARTNERS[key].name),
      wishes: this.wishList().map((wish) => wish.text),
      wishesInTheWay: this.wishesInTheWay(),
      options: this.choices().map((c, i) => ({
        option: i + 1, name: c.name, chosen: c.chosen, backAtHotel: toClock(c.plan.end), extraFeesUsd: c.plan.fee, changesToConfirm: c.plan.changes,
        keeps: Object.keys(STOPS).filter((stop) => stop !== "hotel" && c.plan.minutes[stop]).map((stop) => `${stop} ${c.plan.minutes[stop]} min`),
        leavesOut: Object.keys(STOPS).filter((stop) => !c.plan.minutes[stop]),
      })),
      noAnswerFrom: this.silent().map((key) => PARTNERS[key].name),
      bookings: KEYS.map((key) => ({ company: PARTNERS[key].name, link: PARTNERS[key].home, was: toClock(this.bookings[key].booked.start), now: plan?.used[key] ? toClock(plan.used[key].start) : null, feeUsd: plan?.used[key]?.fee ?? 0, state: state(key), ...(plan?.used[key]?.way ? { otherWay: plan.used[key].way } : {}), ...(plan?.used[key]?.parts ? { inTwoHalves: plan.used[key].parts.map((p) => `${p.people} at ${p.start}`) } : {}) })),
      lastNo: this.news ? { company: this.news.name, time: this.news.start } : null,
    };
  }
}
