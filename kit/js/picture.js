// This company's own place, made of points of light, at the top of its pages.
import { COMPANY } from "./company.js";
import { Hologram, icon } from "./hologram.js";

/** Without the picture, a drawn sign stands in for it. */
function flat(on) {
  document.documentElement.classList.toggle("no-hologram", on);
  document.getElementById("flat").innerHTML = icon(COMPANY.place);
  document.getElementById("pause").hidden = on;
}

export function showPlace() {
  const canvas = document.getElementById("picture"), pause = document.getElementById("pause");
  const picture = new Hologram(canvas, COMPANY.place, { onLost: () => flat(true), onBack: () => flat(false) });
  if (!picture.ready) return flat(true);
  picture.show(COMPANY.place);
  // On a wide page the place stands to the right, clear of the words.
  const aside = () => picture.shift(innerWidth > innerHeight * 1.2 ? -5.5 : innerWidth > innerHeight ? -3 : 0);
  aside();
  addEventListener("resize", aside);
  pause.addEventListener("click", () => {
    const paused = picture.pause(!picture.paused);
    pause.setAttribute("aria-pressed", String(paused));
    pause.textContent = paused ? "▶" : "❚❚";
  });
}
