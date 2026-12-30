// Hotel Saltmarsh: a made-up hotel with synthetic data. Its own rules decide what it offers.
export const BOOKING = { number: "HS-4475", people: 32, start: 16 * 60, until: 16 * 60 + 30 };
const BEDS = 78;
const NIGHT_FEE = { from: 22 * 60, fee: 40 };
// Half hours the desk has promised to other groups.
const DESK_BUSY = new Set([990, 1020, 1140, 1170]);
export function everyTime(people) {
  const times = [];
  for (let start = 15 * 60; start <= 23 * 60; start += 30) {
    if (people > BEDS) times.push({ start, no: `The hotel has ${BEDS} beds.` });
    else if (DESK_BUSY.has(start)) times.push({ start, no: "The desk is checking in another group then." });
    else times.push({ start, until: start + 30, fee: start >= NIGHT_FEE.from ? NIGHT_FEE.fee : 0 });
  }
  return times;
}
