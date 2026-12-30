// Tern & Thyme: a made-up restaurant with synthetic data. Its own rules decide what it offers.
export const BOOKING = { number: "TT-9061", people: 32, start: 19 * 60, until: 21 * 60 };
const SEATS = 60;
const LATE_KITCHEN = 20 * 60 + 30;
// Seats already taken, by table time.
const TAKEN = { 1080: 22, 1110: 40, 1170: 20, 1200: 44, 1230: 10 };
export function everyTime(people) {
  const times = [];
  for (let start = 17 * 60 + 30; start <= 21 * 60; start += 30) {
    const room = SEATS - (TAKEN[start] ?? 0);
    if (people > room) times.push({ start, no: `Only ${room} seats are left then.` });
    else times.push({ start, until: start + 120, fee: start >= LATE_KITCHEN ? 5 * people : 0 });
  }
  return times;
}
