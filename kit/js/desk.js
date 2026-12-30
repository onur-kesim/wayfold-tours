// What this company can offer for a booking on a date. The same code answers the page,
// other sites' assistants and the window where a guest confirms a change.
import * as rules from "./rules.js";
const { BOOKING, everyTime } = rules;
/** Minutes between the two halves of a group that comes in two parts. */
export const BETWEEN_HALVES = 30;
/** The other ways a company's rules may allow, in the words every site and assistant uses for them. */
export const WAYS = {
  "two halves": "The group comes in two halves, half an hour apart.",
  "after hours": "The group comes after the usual last time, and staff stay on for a fee.",
};
import { COMPANY } from "./company.js";
import { toClock, toMinutes } from "./clock.js";

const ownStorage = () => { try { return globalThis.localStorage ?? null; } catch { return null; } };

export class Desk {
  /** :param storage: Keeps times that staff marked as taken. Without one, nothing is taken. */
  constructor(storage = ownStorage()) {
    this.storage = storage;
    this.taken = new Set(JSON.parse(storage?.getItem("taken") ?? "[]"));
  }

  /** The test switch on the company's page: its window then confirms another time than asked. */
  static confirmsAnotherTime(storage = ownStorage()) { return storage?.getItem("confirm-another-time") === "yes"; }
  static setConfirmsAnotherTime(on, storage = ownStorage()) { storage?.setItem("confirm-another-time", on ? "yes" : "no"); }

  setTaken(date, start, on) {
    if (on) this.taken.add(`${date} ${start}`);
    else this.taken.delete(`${date} ${start}`);
    this.storage?.setItem("taken", JSON.stringify([...this.taken]));
  }

  /** Every time in the book for that many people, with staff's marks applied. */
  book(date, people) {
    return everyTime(people).map((t) => (this.taken.has(`${date} ${t.start}`) ? { start: t.start, no: t.no ?? "That time has just been taken.", marked: true } : t));
  }

  /**
   * The times a group could come in two halves, half an hour apart. Each half is checked
   * against the book on its own, so two halves can fit where the whole group cannot.
   */
  halves(date, people, first) {
    const [a, b] = [Math.ceil(people / 2), Math.floor(people / 2)];
    const second = new Map(this.book(date, b).filter((t) => !t.no).map((t) => [t.start, t]));
    const times = [];
    for (const one of this.book(date, a)) {
      const two = second.get(one.start + BETWEEN_HALVES);
      if (one.no || !two || one.start < first) continue;
      times.push({ start: toClock(one.start), until: toClock(Math.min(one.until, two.until)), feeUsd: one.fee + two.fee, parts: [{ start: toClock(one.start), people: a }, { start: toClock(two.start), people: b }] });
    }
    return times;
  }

  /** A time after the usual last one, when staff stay on for a fee a person. */
  lateEntry(date, people, first) {
    const late = rules.LATE_ENTRY;
    if (!late || people > late.most || late.start < first || this.taken.has(`${date} ${late.start}`)) return [];
    return [{ start: toClock(late.start), until: toClock(late.until), feeUsd: late.feePerPerson * people }];
  }

  /** The ways this company's own rules allow, by name. */
  canDo() {
    return [...(rules.TWO_HALVES ? ["two halves"] : []), ...(rules.LATE_ENTRY ? ["after hours"] : [])];
  }

  /**
   * What else this company can do for a group: one way, or every way its rules allow.
   * A way it does not have is answered with a plain no and with what it can do instead.
   */
  otherWays({ date, people, from, way = "any" }) {
    const first = toMinutes(from);
    if (typeof date !== "string" || !/^\d{4}-\d\d-\d\d$/.test(date) || first === null) return { ok: false, reason: "Give the date as YYYY-MM-DD and the time as HH:MM." };
    if (!Number.isInteger(people) || people < 1) return { ok: false, reason: "Say how many people." };
    if (way !== "any" && !Object.hasOwn(WAYS, way)) return { ok: false, reason: `Give the way as "any" or one of: ${Object.keys(WAYS).join(", ")}.` };
    const canDo = this.canDo();
    const times = { "two halves": () => (people < 2 ? [] : this.halves(date, people, first).slice(0, 6)), "after hours": () => this.lateEntry(date, people, first) };
    const ways = canDo.filter((name) => way === "any" || way === name).map((name) => ({ way: name, what: WAYS[name], times: times[name]() }));
    // A way with no times is still in the answer: it tells the asking page that an earlier offer is gone.
    const any = ways.some((item) => item.times.length);
    const answer = { ok: true, company: COMPANY.name, date, people, ways, canDo };
    if (way !== "any" && !canDo.includes(way)) answer.note = canDo.length ? `${COMPANY.name} cannot do that. It can do: ${canDo.join(", ")}.` : `${COMPANY.name} cannot do that, and has no other way to offer. Its plain times are all it has.`;
    else if (!any) answer.note = canDo.length ? "Nothing fits on that date from that time." : `${COMPANY.name} has no other way to offer. Its plain times are all it has.`;
    return answer;
  }

  /** The times a group could have. Refuses a request it cannot answer, with the reason. */
  findTimes({ date, people, from, groups = 1 }) {
    const first = toMinutes(from);
    if (typeof date !== "string" || !/^\d{4}-\d\d-\d\d$/.test(date) || first === null) return { ok: false, reason: "Give the date as YYYY-MM-DD and the time as HH:MM." };
    if (!Number.isInteger(people) || people < 1) return { ok: false, reason: "Say how many people." };
    if (groups !== 1 && groups !== 2) return { ok: false, reason: "A group can come whole (groups 1) or in two halves (groups 2)." };
    if (groups === 2) {
      if (!rules.TWO_HALVES) return { ok: false, reason: `${COMPANY.name} cannot take a group in two halves.` };
      if (people < 2) return { ok: false, reason: "One person cannot come in two halves." };
      return { ok: true, company: COMPANY.name, date, people, inTwoHalves: true, times: this.halves(date, people, first).slice(0, 14), notPossible: [] };
    }
    const later = this.book(date, people).filter((t) => t.start >= first);
    return {
      ok: true, company: COMPANY.name, date, people,
      times: later.filter((t) => !t.no).slice(0, 14).map((t) => ({ start: toClock(t.start), until: toClock(t.until), feeUsd: t.fee })),
      notPossible: later.filter((t, i) => t.no && later.findIndex((other) => other.start === t.start) === i).slice(0, 8).map((t) => ({ start: toClock(t.start), reason: t.no })),
    };
  }

  /** What the window answers when a time is not possible: the reason, and the book from when the group can come. */
  refusal(request, reason) {
    const from = toMinutes(request.from) === null ? request.start : request.from;
    return { ok: false, said: "no", reason, fresh: this.findTimes({ date: request.date, people: request.people, from }) };
  }

  /** Check one change at the last moment. Only this answer counts. */
  check({ bookingNumber, date, people, start, until, feeUsd, parts, way }) {
    if (bookingNumber !== BOOKING.number) return { ok: false, reason: "There is no booking with that number." };
    if (way !== undefined) {
      // Another way of coming: it must still be in this company's own book, exactly as asked.
      const other = this.otherWays({ date, people, from: start, way });
      if (!other.ok) return other;
      const time = other.ways[0]?.times.find((t) => t.start === start && t.until === until && t.feeUsd === feeUsd && JSON.stringify(t.parts ?? null) === JSON.stringify(parts ?? null));
      return time ? { ok: true, time } : { ok: false, reason: other.note ?? `That is no longer possible ${way === "two halves" ? "in two halves" : way}.` };
    }
    if (parts !== undefined) return { ok: false, reason: "A group in parts needs the way it comes." };
    const found = this.findTimes({ date, people, from: start });
    if (!found.ok) return found;
    const time = found.times.find((t) => t.start === start && t.until === until && t.feeUsd === feeUsd);
    if (time) return { ok: true, time };
    const why = found.notPossible.find((t) => t.start === start);
    return { ok: false, reason: why?.reason ?? "The company no longer offers that time at that price." };
  }
}
