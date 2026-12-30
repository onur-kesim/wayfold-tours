# Wayfold Tours

**A tour group lands three hours late. One approval asks four companies, and plain code puts the day back together.**

[Try the site](https://wayfold-tours.netlify.app/) (no key needed) · [Watch the video, 95 seconds](https://youtu.be/gaFjeWfu8dw)

![The new day: the museum is back, in two halves](docs/museum_is_back.png)

Five open agentic websites, built for the
[Open Agentic Web Challenge](https://cognizant-agenticweb.devpost.com/) on the
[agentic-web](https://github.com/cognizant-ai-labs/agentic-web) specification and its reference runtime.

This is not client work. The tour company, the four companies, the town and all bookings are made up. Nothing is
really booked or charged.

## The idea

Agents ask. Code plans. People decide.

- **One card, four companies.** The visitor sees every address and the exact words each company gets, then says yes once.
- **A planner without a model.** Code on the page tries the orders of the stops with the times the companies offered.
- **A question that is on no form.** The only entry left for 32 people is too late for a real visit. Ask whether the
  group can come in two halves, and the museum's agent answers from the museum's own rules.
- **A person confirms.** Every change is confirmed in that company's own window, or entered after a phone call.
  No agent can confirm, cancel or pay.

| Site | Address |
| --- | --- |
| Wayfold Tours, the tour desk | https://wayfold-tours.netlify.app |
| Brindle Coaches | https://brindle-coaches.netlify.app |
| Alder Harbour Museum | https://alder-harbour-museum.netlify.app |
| Tern & Thyme, a restaurant | https://tern-and-thyme.netlify.app |
| Hotel Saltmarsh | https://hotel-saltmarsh.netlify.app |

## Three parts you can reuse

Each is one file with no other library. They work with the reference runtime and are under the MIT licence.

| File | What it does |
| --- | --- |
| [`tour/js/shared-consent.js`](tour/js/shared-consent.js) | One consent card for several partner sites. It shows the whole text of every request, and a yes covers exactly those words, once. |
| [`kit/js/free-model.js`](kit/js/free-model.js) | When a free OpenRouter model is busy, moves to another free model and tells the visitor which one. It never picks a paid model. |
| [`tour/js/scripted.js`](tour/js/scripted.js) | Lets a visitor without a key watch the real page work. A script answers the model requests, and the page says so. The answers in the file are this site's; the pattern is general. |

![One card with the four questions](docs/one_card.png)

### Use the consent card

```js
import { SharedConsent } from "./js/shared-consent.js";

// The questions your page is about to ask, each as { name, host, text }.
SharedConsent.source = () => questions;

// In the runtime's onConsent hook. The answer is "allow" or "decline".
return SharedConsent.answer(info, chatElement);

// At the start of each message to the assistant:
SharedConsent.granted.clear();
SharedConsent.inMessage = true;

// At its end:
SharedConsent.inMessage = false;
SharedConsent.granted.clear();
```

It relies on the runtime asking for consent one request at a time, as it does today. The card's look is in
`tour/styles.css`; without it the card works but is plain.

### Use the free-model fallback

Load it before the runtime:

```html
<script type="module" src="js/free-model.js"></script>
```

[For builders](https://wayfold-tours.netlify.app/builders.html) has more, with the fields a company publishes so that a
page can plan with its answer.

## Run it on your computer

You need Node.js 22 or newer. It was tested on version 24. There is nothing to install.

```
npm run build
npm run serve
```

Then open http://127.0.0.1:8490/ and press "Try the demo, no key". The four companies run on ports 8491 to 8494.

To build the published sites into `dist/`, use this command, in PowerShell or in Git Bash:

```
node --env-file=live.env build.mjs
```

For addresses of your own, change `addresses.live.json`, which `live.env` points to.

## Tests

Build first. `npm test` checks the planner, the wishes, the record of the day and the free-model fallback. The planner is
checked on two sets of 1,000 random cases, each against a second solver written another way.

The browser tests need Chrome and the five sites running:

```
node tests/browser/story.mjs pictures
```

They were written and run on Windows. If Chrome is somewhere else, put its path in the `CHROME` variable.

## Where things are

| Folder | What is in it |
| --- | --- |
| `tour/` | The tour desk: the page's code, the planner, the consent card |
| `kit/` | What the four company sites share |
| `suppliers/` | Each company's words and its own rules |
| `networks.mjs` | The agents of all five sites |
| `build.mjs` | Writes the five sites |
| `vendor/` | Files from the agentic-web repository |

## Limits

- One day, one group and four companies are built in.
- A company's window checks its book and gives a receipt, but does not write the change into the book.
- A time that staff give away is always seen by the company's window, but its agent may still offer it.
- With free models it works, but slowly. In single runs on 27 December 2026 the new day was on the page 24 seconds after
  the yes, and one question ran out of the runtime's 90 seconds and worked on the next try.
- It has been tried in Chrome only.

Written with the help of AI coding tools.

## Licence

Our own files: MIT, see [LICENSE](LICENSE). That covers the whole project, not only the three parts above. The files in
`vendor/` come from the agentic-web repository and stay under Apache-2.0. The shared agent rules in `networks.mjs` are
adapted from the same repository. See [NOTICE](NOTICE).
