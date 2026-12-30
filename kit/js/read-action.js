// What assistants can do here: read which times a booking could move to, and which other
// ways this company's own rules allow. Both only read the book. Neither changes anything.
import { COMPANY } from "./company.js";
import { Desk, WAYS } from "./desk.js";
const BASE = {
  date: { type: "string", format: "date", description: "The date from the request, YYYY-MM-DD." },
  people: { type: "integer", minimum: 1, maximum: 200, description: "How many people." },
  from: { type: "string", maxLength: 5, description: "The earliest time that would help, HH:MM." },
};
export const FIND_TIMES = {
  name: "find_times",
  description: `Which ${COMPANY.things} this company can still offer a group on one date, from a given time on, each with its end and fee, and which it cannot and why. Changes nothing. Call it before you name any time. Returns ok false with a reason when it cannot answer.`,
  effect: "read",
  inputSchema: { type: "object", additionalProperties: false, required: ["date", "people", "from"], properties: BASE },
  execute: ({ date, people, from }) => new Desk().findTimes({ date, people, from }),
};
export const FIND_OTHER_WAYS = {
  name: "find_other_ways",
  description: `What else ${COMPANY.name} can do for a group when its plain times do not help: every other way its own rules allow, each with its times and fee. Use it when a request asks for anything other than plain times. With way "any" it lists everything this company can do. When the company cannot do what was asked, the result says so and names what it can do instead. Changes nothing.`,
  effect: "read",
  inputSchema: { type: "object", additionalProperties: false, required: ["date", "people", "from", "way"], properties: {
    ...BASE,
    way: { type: "string", enum: ["any", ...Object.keys(WAYS)], description: `The way that fits the request best, or "any". ${Object.entries(WAYS).map(([name, what]) => `"${name}": ${what}`).join(" ")}` } } },
  execute: ({ date, people, from, way }) => new Desk().otherWays({ date, people, from, way }),
};
