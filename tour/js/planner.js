// Puts one day back together from the times the companies offer. No model is involved.
//
// A day is: the coach picks the group up, then the stops in some order, then the hotel.
// Every company offer is {start, until, fee}: be there at start, be done by until.
// An offer with lead is for a group that comes in two halves: the second half enters lead
// minutes after start, so the stay counts from then.

export const STOPS = {
  // A visit shorter than an hour and a quarter is not worth the entry for a group.
  museum: { min: 75, max: 90 },
  walk: { min: 30, max: 60 },
  hotel: { min: 30, max: 30 },
  restaurant: { min: 90, max: 90 },
};
export const WALK_ENDS_BY = 21 * 60;
const LATE_NIGHT = 21 * 60 + 30;

/** Minutes on the road between places. */
export const ROADS = { "airport|museum": 40, "airport|walk": 40, "airport|restaurant": 40, "airport|hotel": 35, "museum|walk": 10, "museum|restaurant": 10, "hotel|museum": 15, "restaurant|walk": 5, "hotel|walk": 15, "hotel|restaurant": 15 };
export const road = (a, b) => (a === b ? 0 : ROADS[[a, b].sort().join("|")]);

function orders(items) {
  if (!items.length) return [[]];
  return items.flatMap((item, i) => orders([...items.slice(0, i), ...items.slice(i + 1)]).map((rest) => [item, ...rest]));
}
const subsets = (items) => items.reduce((all, item) => all.concat(all.map((set) => [...set, item])), [[]]);
// The hotel is never dropped. The rest can be, at a price in value.
const ROUTES = subsets(["museum", "walk", "restaurant"]).flatMap((set) => orders(["hotel", ...set]));

/**
 * What a finished day is worth. One minute in the museum or on the walk is worth 12.
 * A changed booking costs 300, a dollar 3, a minute of waiting 6, a minute after 21:30 6.
 * Time in the rooms after check-in is rest, not waiting.
 */
export function valueOf({ minutes, changes, fee, waiting, end }) {
  return 12 * ((minutes.museum ?? 0) + (minutes.walk ?? 0)) + (minutes.museum ? 1200 : 0) + (minutes.restaurant ? 3600 : 0)
    - 300 * changes - 3 * fee - 6 * waiting - 6 * Math.max(0, end - LATE_NIGHT);
}

/** What the guide may ask for in words. The planner keeps every one of them, or finds no day. */
export const NO_WISHES = Object.freeze({ skip: [], keep: [], backBy: null, maxFee: null, hotelFirst: false, dinnerBy: null, walkMax: null, museumMin: null });
// A latest time for dinner, or a shortest time in the museum, also means that the stop stays in the day.
const routeFits = (route, w) => !w.skip.some((stop) => route.includes(stop)) && w.keep.every((stop) => route.includes(stop)) && (!w.hotelFirst || route[0] === "hotel")
  && (w.dinnerBy === null || route.includes("restaurant")) && ((w.museumMin ?? null) === null || route.includes("museum"));
/** How long the group may stay at a stop, with the guide's wishes applied. */
const stay = (stop, w) => ({ min: stop === "museum" ? w.museumMin ?? STOPS.museum.min : STOPS[stop].min, max: stop === "walk" ? w.walkMax ?? STOPS.walk.max : STOPS[stop].max });

/**
 * Lay one route out against chosen offers. Returns the stops with times, or null when it does not fit.
 * lastBack is the latest the group may be back at the hotel: the driver's end, or an earlier wish.
 */
function layOut(route, chosen, lastBack, wishes) {
  const visits = [];
  let place = "airport";
  let free = chosen.coach.start;
  for (let i = 0; i < route.length; i += 1) {
    const stop = route[i];
    const arrive = free + road(place, stop);
    const offer = chosen[stop];
    const start = offer ? offer.start : arrive;
    const lead = offer?.lead ?? 0;
    if (arrive > start) return null;
    // How long the group can stay before it must leave for the next fixed time.
    let latest = offer ? offer.until : WALK_ENDS_BY;
    let reserve = 0;
    let from = stop;
    for (let j = i + 1; ; j += 1) {
      const next = route[j];
      if (!next) { latest = Math.min(latest, lastBack - reserve - road(from, "hotel")); break; }
      reserve += road(from, next);
      if (chosen[next]) { latest = Math.min(latest, chosen[next].start - reserve); break; }
      latest = Math.min(latest, WALK_ENDS_BY - reserve - stay(next, wishes).min);
      reserve += stay(next, wishes).min;
      from = next;
    }
    const minutes = Math.min(stay(stop, wishes).max, latest - start - lead);
    if (minutes < stay(stop, wishes).min) return null;
    visits.push({ stop, arrive, start, end: start + lead + minutes, lead });
    place = stop;
    free = start + lead + minutes;
  }
  const end = free + road(place, "hotel");
  return end <= lastBack ? { visits, end } : null;
}

/**
 * The best day these offers allow.
 *
 * :param offers: By company (coach, museum, restaurant, hotel), a list of {start, until, fee, booked}.
 *   booked marks the time already agreed, which needs no change.
 * :param ready: When the group can be at the coach.
 * :param wishes: What the guide asked for (see NO_WISHES). A day that breaks one is not a day.
 * :param perChange: Extra cost of each changed booking, to look for the day with the fewest changes.
 * :return: The plan, or null when no day fits.
 */
export function planDay(offers, ready, wishes = NO_WISHES, perChange = 0) {
  let best = null;
  const tooDear = (fee) => wishes.maxFee !== null && fee > wishes.maxFee;
  for (const coach of offers.coach) {
    if (coach.start < ready || tooDear(coach.fee)) continue;
    const lastBack = Math.min(coach.until, wishes.backBy ?? Infinity);
    for (const route of ROUTES) {
      if (!routeFits(route, wishes)) continue;
      // The most this route can be worth: every stop at full length, nothing paid or changed.
      const most = valueOf({ minutes: Object.fromEntries(route.map((stop) => [stop, stay(stop, wishes).max])), changes: 0, fee: 0, waiting: coach.start - ready, end: 0 });
      // Choose offers in the order of the route. free is the earliest the group can leave place.
      const pick = (i, chosen, used, place, free) => {
        const spent = used.reduce((sum, o) => sum + 3 * o.fee + (o.booked ? 0 : 300 + perChange), 0);
        if (free > lastBack || (best && most - spent < best.rank) || tooDear(used.reduce((sum, o) => sum + o.fee, 0))) return;
        if (i < route.length) {
          const stop = route[i];
          const arrive = free + road(place, stop);
          if (stop === "walk") return pick(i + 1, chosen, used, stop, arrive + stay("walk", wishes).min);
          for (const offer of offers[stop]) {
            if (stop === "restaurant" && wishes.dinnerBy !== null && offer.start > wishes.dinnerBy) continue;
            if (offer.start >= arrive) pick(i + 1, { ...chosen, [stop]: offer }, [...used, offer], stop, offer.start + (offer.lead ?? 0) + stay(stop, wishes).min);
          }
          return;
        }
        const day = layOut(route, { ...chosen, coach }, lastBack, wishes);
        if (!day) return;
        const plan = {
          ...day,
          used: { coach, ...chosen },
          minutes: Object.fromEntries(day.visits.map((v) => [v.stop, v.end - v.start - v.lead])),
          fee: used.reduce((sum, o) => sum + o.fee, 0),
          changes: used.filter((o) => !o.booked).length,
          waiting: coach.start - ready + day.visits.reduce((sum, v, n) => sum + (n && day.visits[n - 1].stop === "hotel" ? 0 : v.start - v.arrive), 0),
        };
        plan.value = valueOf(plan);
        plan.rank = plan.value - perChange * plan.changes;
        if (!best || plan.rank > best.rank || (plan.rank === best.rank && plan.end < best.end)) best = plan;
      };
      pick(0, {}, [coach], "airport", coach.start);
    }
  }
  return best;
}
