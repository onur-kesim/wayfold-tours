import test from "node:test";
import assert from "node:assert/strict";
import { Day, KEYS } from "../tour/js/day.js";
import { toClock } from "../tour/js/clock.js";
import * as coach from "../suppliers/rules/coach.js";
import * as museum from "../suppliers/rules/museum.js";
import * as restaurant from "../suppliers/rules/restaurant.js";
import * as hotel from "../suppliers/rules/hotel.js";

const RULES = { coach, museum, restaurant, hotel };
const DATE = "2027-01-09";
const answer = (key, from) => ({
  ok: true, date: DATE, people: 32,
  times: RULES[key].everyTime(32).filter((t) => !t.no && t.start >= from).slice(0, 14).map((t) => ({ start: toClock(t.start), until: toClock(t.until), feeUsd: t.fee })),
});
function late() {
  const day = new Day(DATE);
  assert.equal(day.setLanding("13:40").ok, true);
  day.rebuild(Object.fromEntries(KEYS.map((key) => [key, answer(key, day.earliest(key))])));
  return day;
}
const words = (day) => day.record().map((line) => `${line.name}: ${line.text}`);

test("a yes by phone confirms the change, without a receipt, and the page says so", () => {
  const day = late();
  const request = day.change("coach");
  assert.equal(day.yesByPhone("coach", request), "confirmed");
  assert.equal(day.change("coach"), null);
  assert.equal(day.bookings.coach.receipt, null);
  assert.equal(day.read().bookings[0].state, "confirmed by phone, says the guide");
  assert.equal(toClock(day.plan().used.coach.start), request.start);
  assert.deepEqual(words(day), [`Brindle Coaches: pick-up moved from 11:40 to ${request.start}. No fee. They said yes by phone, this desk entered it, no receipt.`]);
  assert.match(day.record()[0].at, /^\d\d:\d\d$/);
});

test("only the change the plan needs now can get a yes by phone", () => {
  const day = late();
  const request = day.change("coach");
  assert.equal(day.yesByPhone("coach", { ...request, start: "15:10" }), "kept");
  assert.equal(day.yesByPhone("coach", null), "kept");
  assert.equal(day.yesByPhone("coach", request), "confirmed");
  assert.equal(day.yesByPhone("coach", request), "kept", "a second press");
  assert.equal(day.record().length, 1);
});

test("a yes by phone can be taken back, a receipt cannot", () => {
  const day = late();
  const before = JSON.stringify(day.plan());
  const request = day.change("coach");
  day.yesByPhone("coach", request);
  assert.equal(day.undoPhone("coach"), true);
  assert.equal(JSON.stringify(day.plan()), before);
  assert.deepEqual(day.change("coach"), request);
  assert.equal(day.takeResult("coach", request, { ok: true, ...request, receipt: "R1" }), "confirmed");
  assert.equal(day.undoPhone("coach"), false);
  assert.match(words(day)[1], /taken back on this page/);
  assert.match(words(day)[2], /This desk confirmed it in their window, receipt R1\.$/);
});

test("the record keeps every no and every yes the page did not take, without the company's words", () => {
  const day = late();
  const request = day.change("coach");
  assert.equal(day.takeResult("coach", request, { ok: true, ...request, start: "15:10", receipt: "R2" }), "mismatch");
  assert.equal(day.takeResult("coach", request, { ok: false, said: "no", reason: "SECRET WORDS" }), "no");
  const other = Object.keys(day.bookings).find((key) => day.change(key));
  day.refuse(other, day.change(other));
  const list = words(day);
  assert.equal(list.length, 3);
  assert.match(list[0], /did not take\. Call them\.$/);
  assert.equal(list[1], `Brindle Coaches: no to ${request.start}, in their window.`);
  assert.match(list[2], /by phone\.$/);
  assert.doesNotMatch(list.join(" "), /SECRET|R2/);
});

test("opening the bookings again keeps the record and forgets that a yes came by phone", () => {
  const day = late();
  day.yesByPhone("coach", day.change("coach"));
  day.startAgain();
  assert.equal(day.bookings.coach.byPhone, false);
  assert.deepEqual(day.bookings.coach.earlier, []);
  assert.equal(day.record().length, 1);
});

test("the record says what each company was asked and what it answered, from checked data", () => {
  const day = new Day(DATE);
  day.setLanding("13:40");
  for (const key of KEYS) day.noteAsked(key, `question for ${key}`);
  const good = answer("coach", day.earliest("coach"));
  day.rebuild({ coach: good, museum: { ...answer("museum", day.earliest("museum")), people: 3 }, hotel: answer("hotel", day.earliest("hotel")) });
  const list = words(day);
  assert.equal(list.length, 8);
  assert.equal(list[0], "Brindle Coaches: asked, with this desk’s OK: “question for coach”");
  const said = (name) => list.find((line) => line.startsWith(`${name}: answered`));
  assert.ok(said("Brindle Coaches").startsWith(`Brindle Coaches: answered: ${good.times[0].start}`), said("Brindle Coaches"));
  assert.equal(said("Alder Harbour Museum"), "Alder Harbour Museum: answered: an answer the page could not use.");
  assert.equal(said("Tern & Thyme"), "Tern & Thyme: answered: no answer.");
  // Two halves, asked later: only the new part of the answer is written.
  day.noteAsked("museum", "can the group come in two halves?");
  day.rebuild({ coach: good }, { museum: { ok: true, date: DATE, people: 32, ways: [{ way: "two halves", times: [{ start: "15:30", until: "18:00", feeUsd: 64, parts: [{ start: "15:30", people: 16 }, { start: "16:00", people: 16 }] }] }] } });
  assert.equal(day.record().length, 10, "a company that was not asked got a line");
  assert.equal(words(day)[9], "Alder Harbour Museum: answered: two halves: 15:30 + 16:00 (64 USD).");
});

// The sentences of the submission: the yes is kept, the page names the booking to call about, and it cancels nothing.
test("a coach that says no after the museum said yes: the museum stays, and nothing is cancelled", () => {
  let [kept, named] = [0, 0];
  for (const start of ["15:30", "16:00", "16:30"]) {
    const day = late();
    const [h, m] = start.split(":").map(Number);
    const second = toClock(h * 60 + m + 30);
    day.noteAsked("museum");
    day.rebuild({}, { museum: { ok: true, date: DATE, people: 32, ways: [{ way: "two halves", times: [{ start, until: "18:00", feeUsd: 0, parts: [{ start, people: 16 }, { start: second, people: 16 }] }] }] } });
    const request = day.change("museum");
    if (!request) continue;
    assert.equal(day.takeResult("museum", request, { ok: true, ...request, receipt: "M1" }), "confirmed");
    // The coach says no to one time after another, until it has none left.
    for (let i = 0; i < 20 && day.change("coach"); i += 1) {
      const coachRequest = day.change("coach");
      day.takeResult("coach", coachRequest, { ok: false, said: "no", reason: "No driver." });
      assert.equal(day.bookings.museum.receipt, "M1", "the museum's yes was lost");
      assert.equal(toClock(day.bookings.museum.confirmed.start), start);
      const plan = day.plan();
      if (!plan) break;
      assert.notEqual(toClock(plan.used.coach.start), coachRequest.start, "the refused time is still in the plan");
      if (plan.leftOut) { assert.deepEqual(day.read().confirmedButLeftOut, ["Alder Harbour Museum"]); named += 1; }
      else { assert.equal(toClock(plan.used.museum.start), start); kept += 1; }
    }
  }
  assert.ok(kept > 0, "never planned around the confirmed museum");
  assert.ok(named > 0, "never named the booking to call about");
});

// A yes by phone is only the guide's word. A new landing time must not turn it into a plain booking.
for (const [how, again] of [["a new landing time", (day) => day.setLanding("13:45")], ["opening all bookings again", (day) => day.startAgain()]]) {
  test(`after ${how}, a yes by phone still says that it has no receipt, and can still be taken back`, () => {
    const day = late();
    const request = day.change("coach");
    day.yesByPhone("coach", request);
    again(day);
    assert.equal(toClock(day.bookings.coach.booked.start), request.start);
    assert.equal(day.phoned("coach"), true, "the mark is gone");
    assert.match(day.read().bookings[0].state, /by phone, says the guide$/);
    assert.equal(day.undoPhone("coach"), true, "it cannot be taken back");
    assert.equal(toClock(day.bookings.coach.booked.start), "11:40", "the booking before the phone call did not come back");
    assert.equal(day.phoned("coach"), false);
    assert.equal(day.undoPhone("coach"), false);
    assert.match(words(day).at(-1), new RegExp(`the yes by phone to ${request.start} was taken back`));
  });
}

test("a receipt after a yes by phone ends the phone mark, also when the bookings open again", () => {
  const day = late();
  day.yesByPhone("coach", day.change("coach"));
  day.setLanding("14:40");
  day.rebuild(Object.fromEntries(KEYS.map((key) => [key, answer(key, day.earliest(key))])));
  const request = day.change("coach");
  assert.ok(request, "the later landing needs a new pick-up");
  assert.equal(day.takeResult("coach", request, { ok: true, ...request, receipt: "R9" }), "confirmed");
  assert.equal(day.phoned("coach"), false);
  assert.equal(day.undoPhone("coach"), false);
  day.startAgain();
  assert.equal(day.phoned("coach"), false);
  assert.deepEqual(day.bookings.coach.earlier, ["R9"]);
});
