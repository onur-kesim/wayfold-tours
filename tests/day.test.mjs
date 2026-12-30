import test from "node:test";
import assert from "node:assert/strict";
import { Day, KEYS } from "../tour/js/day.js";
import { road, STOPS, WALK_ENDS_BY } from "../tour/js/planner.js";
import { toClock, toMinutes } from "../tour/js/clock.js";
import * as coach from "../suppliers/rules/coach.js";
import * as museum from "../suppliers/rules/museum.js";
import * as restaurant from "../suppliers/rules/restaurant.js";
import * as hotel from "../suppliers/rules/hotel.js";

const RULES = { coach, museum, restaurant, hotel };
const DATE = "2027-01-09";
/** What a company answers, straight from its own rules. gone holds times it has given away. */
const answer = (key, from, gone = new Set()) => ({
  ok: true, date: DATE, people: 32,
  times: RULES[key].everyTime(32).filter((t) => !t.no && t.start >= from && !gone.has(t.start)).slice(0, 14).map((t) => ({ start: toClock(t.start), until: toClock(t.until), feeUsd: t.fee })),
});
function late(minutes) {
  const day = new Day(DATE);
  assert.equal(day.setLanding(toClock(640 + minutes)).ok, true);
  day.rebuild(Object.fromEntries(KEYS.map((key) => [key, answer(key, day.earliest(key))])));
  return day;
}
/** The day keeps road times, every company's own rules and the driver's hours. */
function obeys(day, plan) {
  let place = "airport";
  let now = plan.used.coach.start;
  assert.ok(now >= day.ready);
  for (const v of plan.visits) {
    assert.ok(v.start >= now + road(place, v.stop), `${v.stop} starts before the group arrives`);
    const stay = v.end - v.start - (v.lead ?? 0);
    assert.ok(stay >= STOPS[v.stop].min && stay <= STOPS[v.stop].max);
    if (v.stop === "walk") assert.ok(v.end <= WALK_ENDS_BY);
    else assert.ok(plan.used[v.stop].start === v.start && v.end <= plan.used[v.stop].until);
    [place, now] = [v.stop, v.end];
  }
  assert.ok(now + road(place, "hotel") <= plan.used.coach.until);
  for (const [key, used] of Object.entries(plan.used)) {
    if (used.start === day.bookings[key].booked.start) continue;
    assert.ok(RULES[key].everyTime(32).some((t) => !t.no && t.start === used.start && t.until === used.until && t.fee === used.fee), `${key} never offered ${toClock(used.start)}`);
  }
}

test("five delays give at least three different days, and no plan is made up", () => {
  const days = [60, 120, 180, 240, 300].map((m) => {
    const day = late(m);
    const plan = day.plan();
    assert.ok(plan, `+${m} has a day`);
    obeys(day, plan);
    return JSON.stringify([plan.used.coach.start, plan.visits.map((v) => [v.stop, v.start, v.end])]);
  });
  assert.ok(new Set(days).size >= 3, `${new Set(days).size} different days`);
  // Landing at 23:30: the coach company has no pick-up that late.
  const hopeless = late(770);
  assert.equal(hopeless.plan(), null);
  assert.equal(hopeless.read().day, null);
  assert.equal(hopeless.read().noDayFits, true);
});

test("300 random chains of yes and no: the new day obeys the rules and confirmed times never move", () => {
  let seed = 7;
  const random = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor((seed / 2147483648) * n); };
  let refusals = 0;
  for (let i = 0; i < 300; i += 1) {
    const day = late(60 + 5 * random(60));
    const gone = Object.fromEntries(KEYS.map((key) => [key, new Set()]));
    const agreed = {};
    for (let step = 0; step < 40; step += 1) {
      const open = KEYS.filter((key) => day.change(key));
      if (!open.length) break;
      const key = open[random(open.length)];
      const request = day.change(key);
      if (random(2)) {
        assert.equal(day.takeResult(key, request, { ok: true, start: request.start, until: request.until, feeUsd: request.feeUsd, receipt: "R" }), "confirmed");
        agreed[key] = toMinutes(request.start);
      } else {
        refusals += 1;
        gone[key].add(toMinutes(request.start));
        assert.equal(day.takeResult(key, request, { ok: false, said: "no", reason: "Taken.", fresh: answer(key, 0, gone[key]) }), "no");
      }
      const plan = day.plan();
      for (const [k, start] of Object.entries(agreed)) {
        assert.equal(day.bookings[k].confirmed.start, start, `${k} moved`);
        if (plan?.used[k]) assert.equal(plan.used[k].start, start);
      }
      if (!plan) { assert.equal(day.read().noDayFits, true); break; }
      obeys(day, plan);
      for (const k of KEYS) if (plan.used[k]) assert.ok(!gone[k].has(plan.used[k].start), `${k} was refused at that time`);
    }
  }
  assert.ok(refusals > 200, `${refusals} refusals tried`);
});

test("a company's bad or foreign answer is not used", () => {
  const good = answer("museum", 0);
  for (const bad of [null, "16:30", { ...good, date: "2027-01-10" }, { ...good, people: 3 }, { ...good, times: "all" }, { ...good, times: [{ start: "16:30", until: "16:00", feeUsd: 0 }] }, { ...good, times: [{ start: "16:30", until: "18:00", feeUsd: -50 }] }, { ...good, times: [{ start: "<b>", until: "18:00", feeUsd: 0 }] }]) {
    const day = new Day(DATE);
    assert.equal(day.takeAnswer("museum", bad), false, JSON.stringify(bad));
    assert.equal(day.bookings.museum.offers, null);
  }
});

test("a receipt for another time than the guide agreed to is not a yes", () => {
  const day = late(180);
  const request = day.change("restaurant");
  assert.equal(day.takeResult("restaurant", request, { ok: true, ...request, start: "10:00", receipt: "R" }), "mismatch");
  assert.equal(day.bookings.restaurant.confirmed, null);
});

test("a no on the phone: that time is never planned again, although the old offer still lists it", () => {
  const day = late(180);
  let refusals = 0;
  for (const key of ["coach", "hotel", "coach", "restaurant"]) {
    const change = day.change(key);
    if (!change) continue;
    const { start } = change;
    day.refuse(key, start);
    refusals += 1;
    assert.notEqual(day.change(key)?.start, start);
    assert.ok(!day.options(key).some((o) => o.start === toMinutes(start)));
  }
  assert.ok(refusals >= 3, `${refusals} refusals tried`);
});
