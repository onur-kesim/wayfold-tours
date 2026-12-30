// Brindle Coaches: a made-up company with synthetic data. Its own rules decide what it offers.
export const BOOKING = { number: "BC-2207", people: 32, start: 11 * 60 + 40, until: 21 * 60 + 40 };
const SEATS = 49;
const DAY_DRIVER_ENDS = 21 * 60;
const SECOND_DRIVER = { from: 13 * 60, until: 23 * 60 + 30, fee: 160 };
export function everyTime(people) {
  const times = [];
  for (let start = 9 * 60; start <= 22 * 60; start += 20) {
    if (people > SEATS) times.push({ start, no: `The largest coach has ${SEATS} seats.` });
    else {
      // The day driver takes a pick-up only when at least an hour of their day is left.
      if (start + 60 <= DAY_DRIVER_ENDS) times.push({ start, until: DAY_DRIVER_ENDS, fee: 0 });
      if (start >= SECOND_DRIVER.from) times.push({ start, until: SECOND_DRIVER.until, fee: SECOND_DRIVER.fee });
    }
  }
  return times;
}
