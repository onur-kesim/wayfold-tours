import test from "node:test";
import assert from "node:assert/strict";
import { ROADS, STOPS, WALK_ENDS_BY, planDay } from "../tour/js/planner.js";

// A second solver, written another way on purpose: it walks through the day in 5-minute
// steps and tries every next stop and every length of stay. It shares only the tables.
const drive = (a, b) => (a === b ? 0 : ROADS[`${a}|${b}`] ?? ROADS[`${b}|${a}`]);
function slowBest(offers, ready) {
  let best = -Infinity;
  for (const coach of offers.coach.filter((o) => o.start >= ready)) {
    const go = (place, now, done, score, idle) => {
      if (done.includes("hotel")) {
        const end = now + drive(place, "hotel");
        if (end <= coach.until) best = Math.max(best, score - 6 * idle - 6 * Math.max(0, end - 1290));
      }
      for (const stop of ["museum", "walk", "hotel", "restaurant"]) {
        if (done.includes(stop)) continue;
        const arrive = now + drive(place, stop);
        const choices = stop === "walk" ? [{ start: arrive, until: WALK_ENDS_BY, fee: 0, booked: true }] : offers[stop];
        for (const o of choices) {
          if (o.start < arrive) continue;
          for (let stay = STOPS[stop].min; stay <= STOPS[stop].max; stay += 5) {
            const leave = o.start + stay;
            if (leave > o.until || leave > coach.until) break;
            const gain = stop === "museum" ? 1200 + 12 * stay : stop === "walk" ? 12 * stay : stop === "restaurant" ? 3600 : 0;
            go(stop, leave, [...done, stop], score + gain - 3 * o.fee - (o.booked ? 0 : 300), idle + (place === "hotel" ? 0 : o.start - arrive));
          }
        }
      }
    };
    go("airport", coach.start, [], -3 * coach.fee - (coach.booked ? 0 : 300), coach.start - ready);
  }
  return best;
}
function checkRules(plan, offers, ready) {
  let place = "airport";
  let now = plan.used.coach.start;
  assert.ok(now >= ready && offers.coach.includes(plan.used.coach));
  for (const v of plan.visits) {
    assert.equal(v.arrive, now + drive(place, v.stop));
    assert.ok(v.start >= v.arrive);
    const stay = v.end - v.start;
    assert.ok(stay >= STOPS[v.stop].min && stay <= STOPS[v.stop].max);
    if (v.stop === "walk") assert.ok(v.end <= WALK_ENDS_BY);
    else {
      const offer = plan.used[v.stop];
      assert.ok(offers[v.stop].includes(offer) && offer.start === v.start && v.end <= offer.until);
    }
    place = v.stop;
    now = v.end;
  }
  assert.equal(plan.end, now + drive(place, "hotel"));
  assert.ok(plan.end <= plan.used.coach.until);
  assert.ok(plan.visits.some((v) => v.stop === "hotel"));
}
test("1,000 random sets of offers: same value as a second solver, and no rule broken", () => {
  let seed = 20261225;
  const random = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor((seed / 2147483648) * n); };
  const some = (max, from, to, long, fees) => Array.from({ length: random(max + 1) }, () => {
    const start = from + 5 * random((to - from) / 5);
    return { start, until: start + long[random(long.length)], fee: fees[random(fees.length)], booked: random(4) === 0 };
  });
  let none = 0;
  for (let i = 0; i < 1000; i += 1) {
    const ready = 600 + 5 * random(120);
    const offers = { coach: some(3, ready - 30, ready + 90, [300, 400, 540], [0, 160]), museum: some(4, 700, 1020, [60, 75, 120], [0]), restaurant: some(4, 1050, 1260, [90, 120], [0, 64]), hotel: some(4, 840, 1350, [30, 60], [0, 40]) };
    const plan = planDay(offers, ready);
    const other = slowBest(offers, ready);
    if (!plan) { none += 1; assert.equal(other, -Infinity); continue; }
    assert.equal(plan.value, other, `case ${i}`);
    checkRules(plan, offers, ready);
  }
  assert.ok(none > 50 && none < 800, `${none} days without a plan`);
});
