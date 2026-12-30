/*!
 * MIT License. Copyright (c) 2026 Onur Kesim
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy of this software
 * and associated documentation files (the "Software"), to deal in the Software without
 * restriction, including without limitation the rights to use, copy, modify, merge, publish,
 * distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the
 * Software is furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all copies or
 * substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING
 * BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND
 * NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM,
 * DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
 */
// The scripted run: a script plays the model's part, so the page can be tried without a key.
// No AI is used and nothing is sent to an AI provider. Everything else is the real thing:
// the runtime, the four company sites, the consent cards, the private data and the windows.
// The script knows the prepared request, one wish, and questions for one company about another
// way of coming. It matches a few words. For anything else it says that it is a script.

/** The three requests behind the page's buttons. The buttons send exactly these words. */
export const LINES = {
  ask: "Ask all four companies what they can still do today.",
  wish: "Leave out the old town walk, and no extra fees.",
  halves: "Ask the museum whether the group can come in two halves.",
};
const NOT_A_MODEL = "This is the scripted run, so no AI reads your words. The script knows three things: “Ask the four companies”, plain wishes such as “no long walk”, “dinner no later than 19:30” or “no extra fees”, and a question to one company about another way of coming, such as “Can the museum take us in two halves?” or “Can the museum let us in later?”. To say things your own way, add an AI provider key in AI model settings below.";
const ASK_ALL = /\bask (all )?(the )?four companies\b/i;
/** Words a company wrote are quoted as plain text: nothing in them may turn into a link or a heading in the chat. */
const plain = (text) => String(text).replace(/[\[\]()<>*_`#|“”"«»]/g, " ").replace(/https?:\S+/gi, "").replace(/\s+/g, " ").trim();
const COMPANIES = { coach: /\b(coach|bus|driver)\b/i, museum: /\bmuseum\b/i, restaurant: /\b(restaurant|dinner|table)\b/i, hotel: /\b(hotel|check[- ]?in)\b/i };
const WAYS = [["two halves", /\bhal(f|ves)\b|two groups|\bsplit\b/i], ["after hours", /\blater?\b|\bafter\b|longer|stay open/i]];
/**
 * The wishes the script can read in the guide's words, as the fields of website_set_wishes.
 * A question ("can the museum let us in later?") is never a wish.
 */
export function wishesIn(said) {
  if (/\?\s*$|^\s*(please\s+)?(ask|can|could|would|will|does|do|is|are)\b/i.test(said)) return null;
  // "7:30 pm" and a bare "7:30" are the evening: this group lands after noon. "07:30" and "7:30 am" are the morning.
  const clock = (text) => {
    if (!text) return undefined;
    const [, hour, minute = "00", half] = text.match(/^(\d{1,2})(?:[:.](\d\d))?\s*([ap])?/i);
    const h = Number(hour);
    const evening = half ? half.toLowerCase() === "p" : hour.length === 1;
    const full = h > 12 || (h === 12 && !half) ? h : (h % 12) + (evening ? 12 : 0);
    return `${String(full).padStart(2, "0")}:${minute}`;
  };
  const time = "(\\d{1,2}(?:[:.]\\d\\d)?\\s*[ap]\\.?\\s?m\\b|\\d{1,2}[:.]\\d\\d)";
  const by = "(?:no later than|not later than|not after|latest|before|until|by|at)";
  const wish = {};
  const skip = [["walk", "(?:old town )?walk"], ["museum", "museum"], ["dinner", "dinner"]].filter(([, word]) => new RegExp(`\\b(?:leave out|skip|drop|without|no)\\s+(?:the\\s+)?${word}\\b`, "i").test(said)).map(([name]) => name);
  if (skip.length) wish.skip = skip;
  if (!skip.includes("walk") && /\b(no|not a|without a) long walk\b|\bshort(er)? walk\b/i.test(said)) wish.walk_max_min = 30;
  const dinner = clock(said.match(new RegExp(`\\bdinner\\b[^.;?]{0,20}?\\b${by}\\s+${time}`, "i"))?.[1]);
  if (dinner) wish.dinner_by = dinner;
  const back = clock(said.match(new RegExp(`\\bback\\b[^.;?]{0,20}?\\b${by}\\s+${time}`, "i"))?.[1]);
  if (back) wish.back_by = back;
  if (/\bno (extra |more )?fees?\b/i.test(said)) wish.max_fee_usd = 0;
  if (/\bhotel first\b/i.test(said)) wish.hotel_first = true;
  return Object.keys(wish).length ? wish : null;
}
const PREPARED = /which [\w -]+ times can you offer/;
const FACTS = /(\d+) people, (\d{4}-\d\d-\d\d).*?from (\d\d:\d\d)/;
const parse = (text) => { try { const value = JSON.parse(text); return value?.result ?? value; } catch { return null; } };
/** Another agent's reply arrives as plain words, or wrapped by the runtime as {"text": "..."}. */
const wordsOf = (reply) => { const value = parse(reply); return typeof value?.text === "string" ? wordsOf(value.text) : String(reply); };
/** A desk's request arrives as plain words or as {"request": "..."}. */
const requestIn = (said) => String(parse(said)?.request ?? said).trim();
/** "Ask the museum whether the group can come in two halves." becomes "can the group come in two halves?". */
const asQuestion = (said) => {
  const [, who, rest] = said.match(/^(?:please\s+)?ask\s+(?:the\s+)?[\w&' ]+?\s+(?:whether|if)\s+(.+?)\s+can\s+(.+)$/i) ?? [];
  const text = (who ? `can ${who} ${rest}` : said).replace(/[.!?\s]+$/, "").slice(0, 140);
  return `${text}?`;
};
const NAME = { "two halves": "In two halves", "after hours": "After hours" };
const describe = (way) => {
  const t = way.times[0];
  const fee = t.feeUsd ? `${t.feeUsd} USD` : "no fee";
  return t.parts ? `${t.parts[0].people} at ${t.parts[0].start} and ${t.parts[1].people} at ${t.parts[1].start}, until ${t.until}, ${fee}` : `${t.start} to ${t.until}, ${fee}`;
};

/**
 * What the script answers to one model request.
 *
 * :param body: The request the runtime would send to a model: messages and tools.
 * :return: {calls: [[tool name, arguments]], text}. One of the two is empty.
 */
export function scriptedAnswer({ messages = [], tools = [] }) {
  const names = tools.map((tool) => tool.function.name);
  const last = messages.map((m) => m.role).lastIndexOf("user");
  const said = String(messages[last]?.content ?? "");
  const results = messages.slice(last + 1).filter((m) => m.role === "tool").map((m) => String(m.content ?? ""));
  // A company's own assistant: look up plain times, or another way of coming, in its own book.
  if (names.includes("website_find_times")) {
    const [, people, date, from] = said.match(FACTS) ?? [];
    if (!people) return { calls: [], text: "Please give the date, the number of people and the earliest time." };
    const facts = { people: Number(people), date, from };
    if (PREPARED.test(said)) return results.length ? { calls: [], text: "These are the times we can offer." } : { calls: [["website_find_times", facts]], text: "" };
    if (!results.length) return { calls: [["website_find_other_ways", { ...facts, way: WAYS.find(([, words]) => words.test(said))?.[0] ?? "any" }]], text: "" };
    const found = parse(results.at(-1));
    if (!found?.ok) return { calls: [], text: `We could not look that up: ${found?.reason ?? "no reason given"}` };
    const open = found.ways.filter((way) => way.times.length);
    return { calls: [], text: open.length ? `We can offer this. ${open.map((way) => `${NAME[way.way] ?? way.way}: ${describe(way)}.`).join(" ")}` : `No. ${found.note}` };
  }
  // A desk: read the prepared question, then ask its one company.
  const question = names.find((name) => /^website_get_\w+_question$/.test(name));
  if (question) {
    const partner = names.find((name) => !name.startsWith("website_") && name !== "render_cruse");
    const request = requestIn(said);
    if (!results.length) return { calls: [[question, {}]], text: "" };
    if (results.length === 1) {
      const prepared = parse(results[0]);
      if (!prepared?.question || !partner) return { calls: [], text: "There is nothing to ask this company now." };
      // "ask" is the prepared question, word for word. Anything else is the guide's own question,
      // after the same three facts: how many people, which date, from what time.
      if (/^ask$/i.test(request)) return { calls: [[partner, { request: prepared.question }]], text: "" };
      return { calls: [[partner, { request: `${prepared.people} people, ${prepared.date}, from ${prepared.earliest}: ${asQuestion(request)}` }]], text: "" };
    }
    const reply = wordsOf(results[1]);
    if (/^The user declined/.test(reply)) return { calls: [], text: "Nothing was sent." };
    if (!reply.trim() || /^(Skipped|Error from)/.test(reply)) return { calls: [], text: "The company did not answer." };
    // The company's words are passed on as a quotation, cut short. In this run they reach no model.
    return { calls: [], text: /^ask$/i.test(request) ? "The company answered." : `The company answered: ${plain(reply).slice(0, 160)}` };
  }
  // The tour desk.
  if (ASK_ALL.test(said)) {
    const desks = names.filter((name) => name.endsWith("_desk"));
    if (!results.length) return { calls: desks.map((name) => [name, { request: "ask" }]), text: "" };
    if (results.length === desks.length) return { calls: [["website_rebuild_day", {}]], text: "" };
    const day = parse(results.at(-1));
    if (!day?.ok) return { calls: [], text: day?.reason ?? "The day on the page is unchanged." };
    const open = day.bookings.filter((b) => b.state === "needs the guide's OK").length;
    const silent = day.noAnswerFrom?.length ? ` No answer from ${day.noAnswerFrom.join(" and ")}.` : "";
    const lost = day.day?.droppedToday ?? [];
    if (day.noDayFits) return { calls: [], text: `The companies answered, but no day fits this landing.${silent}` };
    return { calls: [], text: `The new day is on the page${lost.length ? `, but without the ${lost.join(" and the ")}` : ""}.${silent} ${open ? `${open} ${open === 1 ? "change needs" : "changes need"} your OK: press the Confirm button, and that company’s own window opens.` : "No change needs your OK."}` };
  }
  const wish = wishesIn(said);
  if (wish) {
    if (!results.length) return { calls: [["website_set_wishes", wish]], text: "" };
    const day = parse(results.at(-1));
    if (!day?.ok) return { calls: [], text: `The page refused the wish: ${day?.reason ?? "no reason given"}` };
    return { calls: [], text: day.noDayFits && day.companiesAsked ? `With ${day.wishes.length === 1 ? "this wish" : "these wishes"} no day fits. Remove ${day.wishes.length === 1 ? "it" : "one"} on the page.` : day.day ? `Done. The page now keeps to: ${day.wishes.join(", ")}. The group is back at the hotel by ${day.day.backAtHotel}. Remove a wish on the page at any time.` : `Noted: ${day.wishes.join(", ")}. Ask the four companies, and the new day keeps to it.` };
  }
  // A question for one company about another way of coming. The company is the one named first.
  const company = Object.keys(COMPANIES).filter((key) => COMPANIES[key].test(said) && names.includes(`${key}_desk`)).sort((a, b) => said.search(COMPANIES[a]) - said.search(COMPANIES[b]))[0];
  if (company && (WAYS.some(([, words]) => words.test(said)) || /\b(other|another) way\b|\binstead\b/i.test(said))) {
    if (!results.length) return { calls: [[`${company}_desk`, { request: said.slice(0, 200) }]], text: "" };
    const heard = wordsOf(results[0]);
    if (/^(Nothing was sent|The company did not answer|There is nothing to ask)/.test(heard)) return { calls: [], text: `${heard.slice(0, 60)} The day is unchanged.` };
    if (results.length === 1) return { calls: [["website_rebuild_day", {}]], text: "" };
    const day = parse(results.at(-1));
    const quote = plain(heard.replace(/^The company answered:\s*/, ""));
    // Did the day take up what this company just offered?
    const used = day?.ok && day.bookings.find((b) => b.otherWay && day.offeredAnotherWay?.some((offer) => offer.company === b.company && offer.ways.includes(b.otherWay)));
    if (day?.tookBackAnOffer?.length) return { calls: [], text: `Their answer: “${quote}” An offer they made earlier is gone, so the page planned again.` };
    return { calls: [], text: `Their answer: “${quote}” ${used ? `The page checked the offer and planned again with it, as ${used.otherWay}. Confirm it on their site.` : day?.offeredAnotherWay?.length ? "The page checked the offer. Today’s plan is better without it, so the day is unchanged." : "The day is unchanged."}` };
  }
  return { calls: [], text: NOT_A_MODEL };
}

/** Turns the script on for this visit: the runtime's model requests are answered here, in the page. */
export class ScriptedRun {
  static active = false;

  /**
   * :param engine: The runtime's engine. Its key is replaced in memory only, never in storage,
   *   so reloading the page ends the scripted run and brings back the visitor's own setup.
   */
  static start(engine) {
    if (ScriptedRun.active) return;
    ScriptedRun.active = true;
    const router = String(engine.top.llm.baseUrl);
    engine.byokKey = "scripted-run";
    engine.top.llm.apiKey = "scripted-run";
    const real = window.fetch.bind(window);
    let count = 0;
    window.fetch = async (url, options = {}) => {
      const address = String(url?.url ?? url);
      // Only requests to the model router are answered by the script, and none of them leaves the page.
      if (!address.startsWith(router)) return real(url, options);
      if (!options.body) return Response.json({ object: "list", data: [] });
      const { calls, text } = scriptedAnswer(JSON.parse(options.body));
      count += 1;
      const delta = calls.length
        ? { role: "assistant", tool_calls: calls.map(([name, args], index) => ({ index, id: `s${count}_${index}`, type: "function", function: { name, arguments: JSON.stringify(args) } })) }
        : { role: "assistant", content: text };
      const line = (d, finish) => `data: ${JSON.stringify({ choices: [{ index: 0, delta: d, finish_reason: finish }] })}\n\n`;
      return new Response(`${line(delta, null)}${line({}, calls.length ? "tool_calls" : "stop")}data: [DONE]\n\n`, { headers: { "content-type": "text/event-stream" } });
    };
    document.body.classList.add("is-scripted");
  }
}
