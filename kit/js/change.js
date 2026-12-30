// The window where a guest confirms one change on this company's own site. The page that
// opened it sends the request. This window checks it against the company's book right now,
// and only the button here changes anything. No assistant can open or press it.
import { CALLERS, COMPANY } from "./company.js";
import { BOOKING } from "./rules.js";
import { toClock, toMinutes } from "./clock.js";
import { Desk } from "./desk.js";
import { showPlace } from "./picture.js";

const $ = (id) => document.getElementById(id);
let answered = false;

function ask(request, reply) {
  const { start, until, feeUsd, date, people, bookingNumber, parts, way } = request;
  // A group in two halves: say both times and both sizes, as the book has them.
  const when = Array.isArray(parts) && parts.length === 2 ? `${parts[0].start} for ${parts[0].people} people and ${parts[1].start} for ${parts[1].people}` : way ? `${start}, ${way}` : start;
  const say = (title, text, buttons = false, big = parts ? parts.map((p) => p.start).join(" + ") : start, no = false) => {
    $("big").textContent = big;
    $("big").classList.toggle("no", no);
    $("title").textContent = title;
    $("text").textContent = text;
    $("buttons").hidden = !buttons;
    $("close").hidden = buttons;
    $("title").focus();
  };
  const refuse = (reason) => {
    // Send today's book along, so the other page can plan again at once.
    reply(new Desk().refusal(request, reason));
    say(`Sorry, ${start} is not possible`, `${reason} Your ${COMPANY.thing} stays as it was. The page you came from is looking for another time.`, false, undefined, true);
  };
  const first = new Desk().check(request);
  if (!first.ok) return refuse(first.reason);
  say(`Move your ${COMPANY.thing} to ${when}?`, `Booking ${bookingNumber}, ${people} people, ${date}. It was ${toClock(BOOKING.start)}. The new time is ${when}, until ${until}. ${feeUsd ? `This costs ${feeUsd} USD.` : "There is no fee."}`, true);
  $("yes").textContent = feeUsd ? `Move to ${when} for ${feeUsd} USD` : `Move to ${when}`;
  $("yes").onclick = () => {
    // Check again: staff may have changed the book while this window was open.
    const last = new Desk().check(request);
    if (!last.ok) return refuse(last.reason);
    const receipt = `${bookingNumber}-${crypto.randomUUID().slice(0, 4).toUpperCase()}`;
    if (Desk.confirmsAnotherTime()) {
      // A test switch on this company's page: answer with a time the guest did not agree to.
      const other = toClock(toMinutes(start) + 30);
      reply({ ok: true, start: other, until, feeUsd, receipt, ...(way ? { way } : {}), ...(parts ? { parts } : {}) });
      return say(`Moved to ${other}, not ${start}`, "This company’s demo control is on, so its window confirmed a different time from the one you agreed to. The page you came from should refuse it.", false, other);
    }
    // The receipt says the way and the parts too, so the other page can tell exactly what was confirmed.
    reply({ ok: true, start, until, feeUsd, receipt, ...(way ? { way } : {}), ...(parts ? { parts } : {}) });
    say(`Moved to ${when}`, `Receipt ${receipt}.`);
  };
  $("no").onclick = () => {
    reply({ ok: false, said: "kept", reason: "You kept the time as it was." });
    say("Nothing changed", "Your booking stays as it was.", false, toClock(BOOKING.start));
  };
}

window.addEventListener("message", (event) => {
  if (answered || !window.opener || event.source !== window.opener || !CALLERS.includes(event.origin) || event.data?.type !== "change-request") return;
  answered = true;
  const { id, request } = event.data;
  if (![request?.start, request?.until, request?.date, request?.bookingNumber].every((v) => typeof v === "string")) return;
  if (request.from !== undefined && typeof request.from !== "string") return;
  if (request.way !== undefined && typeof request.way !== "string") return;
  if (request.parts !== undefined && !(Array.isArray(request.parts) && request.parts.length === 2 && request.parts.every((p) => typeof p?.start === "string" && Number.isInteger(p?.people)))) return;
  ask(request, (result) => event.source.postMessage({ type: "change-result", id, result }, event.origin));
});
$("close").onclick = () => window.close();
// Tell the opener this window is listening. Each message goes only to a page we know.
if (window.opener) for (const origin of CALLERS) window.opener.postMessage({ type: "change-ready" }, origin);
showPlace();
