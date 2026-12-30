// What the agents can do on this page. Each action uses the same object as the page's buttons.
import { App } from "./js/page.js";
import { KEYS } from "./js/day.js";
import { PARTNERS } from "./js/partners.js";
const NOTHING = { type: "object", properties: {}, additionalProperties: false };

export function registerActions(actions) {
  actions.register({
    name: "get_day",
    description: "Read today's plan: landing, what no longer fits, the new day stop by stop, each booking's state and fee, the guide's wishes, the options to choose from, which company did not answer and the last no. The page's code works all of it out. Call it before every answer about the day: the guide also uses the buttons.",
    effect: "read", inputSchema: NOTHING,
    execute: () => App.day.read(),
  });
  actions.register({
    name: "set_landing",
    description: "Set when the flight landed and plan again. Call it only when the visitor gives a landing time or a delay. The flight was due at 10:40, so three hours late is 13:40. It forgets the companies' earlier answers. Returns the day, or ok false with a reason.",
    effect: "write",
    inputSchema: { type: "object", additionalProperties: false, required: ["landing"], properties: { landing: { type: "string", maxLength: 5, description: "Landing time as HH:MM, 24-hour clock." } } },
    // A new landing time opens every booking again. Once a change is confirmed, only the guide does that, in the field on the page.
    execute: ({ landing }) => App.change(() => App.day.setLandingByAssistant(landing)),
  });
  actions.register({
    name: "rebuild_day",
    description: "Put the companies' answers into the plan and return the new day. The answers arrive as private data that you cannot see, so do not ask for them or type them. Call it once, after the desks have finished: after asking the companies for times, and after a company was asked a question of the guide's own. It contacts nobody.",
    effect: "write", inputSchema: NOTHING,
    slyData: { reads: KEYS.flatMap((key) => [`${key}_times`, `${key}_ways`]), writes: [] },
    execute: (_, context) => App.change(() => App.day.rebuild(
      Object.fromEntries(KEYS.map((key) => [key, context?.slyData?.[`${key}_times`]])),
      Object.fromEntries(KEYS.map((key) => [key, context?.slyData?.[`${key}_ways`]])),
    )),
  });
  const STOPS = { type: "array", items: { type: "string", enum: ["museum", "walk", "dinner"] } };
  actions.register({
    name: "set_wishes",
    description: "Add to what the group needs today, from the guide's words, and plan again. Send only the fields the guide spoke about: a field you leave out stays as it is. The page shows each wish, and the guide can remove it there. It contacts nobody. Returns the day, or ok false with a reason.",
    effect: "write",
    inputSchema: { type: "object", additionalProperties: false, properties: {
      skip: { ...STOPS, description: "Stops to leave out today." },
      keep: { ...STOPS, description: "Stops that must stay in the day." },
      back_by: { type: "string", maxLength: 5, description: "The latest time back at the hotel, HH:MM." },
      dinner_by: { type: "string", maxLength: 5, description: "The latest time dinner may start, HH:MM." },
      max_fee_usd: { type: "integer", minimum: 0, maximum: 5000, description: "The most extra fees in USD. 0 means no extra fees." },
      hotel_first: { type: "boolean", description: "True when the group must go to the hotel before anything else." },
      walk_max_min: { type: "integer", minimum: 30, maximum: 60, description: "The longest the old town walk may last, in minutes, in steps of 5. The walk is 30 to 60 minutes; for no long walk use 30." },
      museum_min_min: { type: "integer", minimum: 75, maximum: 90, description: "The shortest time the group wants in the museum, in minutes, 75 to 90, in steps of 5." } } },
    execute: (wishes) => App.change(() => App.day.mergeWishes(wishes)),
  });
  actions.register({
    name: "choose_option",
    description: "Choose one of the days listed under options in get_day, by its number, when the guide says which one they want. Returns the day, or ok false with a reason.",
    effect: "write",
    inputSchema: { type: "object", additionalProperties: false, required: ["option"], properties: { option: { type: "integer", minimum: 1, maximum: 3, description: "The option's number from get_day." } } },
    execute: ({ option }) => App.change(() => App.day.choose(App.day.choices()[option - 1]?.goal)),
  });
  for (const key of KEYS) {
    actions.register({
      name: `get_${key}_question`,
      description: `Read the one prepared question for ${PARTNERS[key].name}, with its number of people, date and earliest time, and the company's link. Call it before asking.`,
      effect: "read", inputSchema: NOTHING,
      execute: () => {
        const q = App.day.questions().find((question) => question.key === key);
        if (!q) return { ok: false, reason: "This booking is confirmed, so there is nothing to ask." };
        return { ok: true, company: q.name, link: q.link, question: q.text, people: App.day.people, date: App.day.date, earliest: q.earliest };
      },
    });
  }
}
