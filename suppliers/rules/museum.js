// Alder Harbour Museum: a made-up museum with synthetic data. Its own rules decide what it offers.
export const BOOKING = { number: "MU-318", people: 32, start: 13 * 60, until: 18 * 60 };
const CLOSES = 18 * 60;
const LAST_ENTRY = 17 * 60;
const PER_HALF_HOUR = 35;
// People already due, by entry time.
const DUE = { 600: 30, 630: 12, 690: 28, 840: 20, 870: 10, 900: 22, 930: 12, 960: 14, 990: 12 };
/** The museum takes a group in two halves, half an hour apart, when each half fits. */
export const TWO_HALVES = true;
/** One late entry a day: staff stay on for an hour, for a fee a person. */
export const LATE_ENTRY = { start: 17 * 60 + 30, until: 18 * 60 + 30, feePerPerson: 3, most: PER_HALF_HOUR };
export function everyTime(people) {
  const times = [];
  for (let start = 10 * 60; start < CLOSES; start += 30) {
    const room = PER_HALF_HOUR - (DUE[start] ?? 0);
    if (start > LAST_ENTRY) times.push({ start, no: "The last entry is at 17:00." });
    else if (people > room) times.push({ start, no: `Only ${room} more people can enter then.` });
    else times.push({ start, until: CLOSES, fee: 0 });
  }
  return times;
}
