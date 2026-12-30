// The company's own page: its book for one date. Staff can mark a time as taken.
import { BOOKING } from "./rules.js";
import { toClock } from "./clock.js";
import { Desk } from "./desk.js";
import { showPlace } from "./picture.js";
const $ = (id) => document.getElementById(id);
const today = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);

function show() {
  const desk = new Desk();
  const people = Number($("people").value);
  const rows = Number.isInteger(people) && people > 0 ? desk.book($("date").value, people) : [];
  $("message").textContent = rows.length ? "" : "Enter a date and a number of people.";
  const seen = new Map();
  for (const t of rows) seen.set(t.start, [...(seen.get(t.start) ?? []), t]);
  $("times").replaceChildren(...[...seen].map(([start, list]) => {
    const row = document.createElement("li");
    const clock = document.createElement("b");
    clock.textContent = toClock(start);
    const text = document.createElement("span");
    text.textContent = list[0].no ?? list.map((t) => `until ${toClock(t.until)}${t.fee ? `, ${t.fee} USD` : ""}`).join(" or ");
    row.classList.toggle("no", Boolean(list[0].no));
    row.classList.toggle("marked", Boolean(list[0].marked));
    // Every time can be marked, also one that is too full for this group: half a group may still ask for it.
    const button = document.createElement("button");
    button.type = "button";
    const word = list[0].marked ? "Free again" : "Mark as taken";
    button.setAttribute("aria-label", `${word}: ${toClock(start)}`);
    const act = document.createElement("i");
    act.textContent = word;
    button.append(clock, text, act);
    button.onclick = () => { desk.setTaken($("date").value, start, !list[0].marked); show(); document.querySelector(`#times [aria-label$="${toClock(start)}"]`)?.focus(); };
    row.append(button);
    return row;
  }));
}
$("other-time").checked = Desk.confirmsAnotherTime();
$("other-time").addEventListener("change", () => Desk.setConfirmsAnotherTime($("other-time").checked));
$("date").value = today;
$("people").value = BOOKING.people;
for (const id of ["date", "people"]) $(id).addEventListener("input", show);
show();
showPlace();
