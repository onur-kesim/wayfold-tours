// Writes the four company sites from kit/ and suppliers/, then builds all five networks.
//   node build.mjs          Then serve each folder on the port in addresses.json.
// It only writes files inside tour/ and sites/. It deletes nothing.
// For hosting, give other addresses and another folder, and nothing here is touched:
//   node --env-file=live.env build.mjs
import { spawnSync } from "node:child_process";
import { cp, mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { SUPPLIERS } from "./suppliers/definitions.mjs";
import { supplierHocon, tourHocon } from "./networks.mjs";

const here = (path) => fileURLToPath(new URL(path, import.meta.url));
const addresses = JSON.parse(await readFile(here(process.env.WAYFOLD_ADDRESSES ?? "addresses.json"), "utf8"));
// Where the five sites are written: this folder, or a hosting package beside it.
const out = (path) => (process.env.WAYFOLD_OUT ? resolve(here(process.env.WAYFOLD_OUT), path) : here(path));
if (process.env.WAYFOLD_OUT) await cp(here("tour"), out("tour"), { recursive: true });
// Static hosts need to let other sites read the manifest and the network file.
// The bridge page is what another site's assistant waits for, ten seconds at most. Its files import one another in a
// long chain, so the host names them all with the page and the browser fetches them together instead of one by one.
const BRIDGE_FILES = [...["action-bridge", "action-transport", "actions", "form-actions", "trusted-types", "discovered-actions", "web-crypto"].map((name) => `runtime/${name}`), "bridge/bridge-actions", ...["read-action", "company", "desk", "rules", "clock"].map((name) => `js/${name}`)];
const hosting = (bridgeFiles) => ({
  "_headers": `/*
  Access-Control-Allow-Origin: *
/runtime/*
  Cache-Control: public, max-age=600
/js/*
  Cache-Control: public, max-age=600
/bridge/*
  Cache-Control: public, max-age=600
/bridge/action-bridge.html
${bridgeFiles.map((file) => `  Link: </${file}.js>; rel=modulepreload`).join("\n")}
  Link: </bridge/agent-manifest.json>; rel=preload; as=fetch; crossorigin
`,
  // Some hosts leave folders that start with a dot out of an upload, so the two link files are also kept outside one.
  "_redirects": "/.well-known/nsdeploy.json /nsdeploy.json 200\n/.well-known/nsdeploy-agent.json /nsdeploy-agent.json 200\n",
  ".nojekyll": "",
});
const official = here("vendor/agentify-website/");
const siteJs = await readFile(here("vendor/adapted/site.js"), "utf8");
const assistantCss = await readFile(here("vendor/adapted/assistant.css"), "utf8");
const GREETING = /static GREETING = ".*";/;

const manifest = ({ brand, network, agent, description, samples, peers, tools, colour }) => ({
  brand,
  networks: [{ name: network, front_man: agent, hocon: `./${network}.network.json`, description, tags: ["agentified-website"], sample_queries: samples }],
  llm_router: { base_url: "https://api.otari.ai/api/v1", mock: false, byok_router: "https://api.otari.ai/api/v1" },
  allowed_peers: peers,
  peer_policy: { mode: "closed", deny_origins: [], note: peers.length ? "Calls the partner sites in allowed_peers after the visitor agrees." : "Local agents and this site's actions only." },
  agent_mcp: { protocol: "nsdeploy-agent-mcp/v1", network, front_man: agent, available: false, reason: "This is a static bundle; a public MCP facade requires an application host." },
  theme: { primary: colour },
  linking: { protocol: "nsdeploy-link/v1", exports: [{ network, front_man: agent, aliases: [network, agent], url: network }], imports: [], link_updates: { mode: "browser-local" } },
  deployment: { mode: "static", self_contained_runtime: true, browser_mock: false, direct_byok: true, direct_mcp_requires_cors: true, public_mcp_facade: false },
  actions: { version: 1, module: "./site-actions.js", bridge: "./bridge/action-bridge.html", agentTools: tools },
});

const assistant = (title, text) => `<section id="assistant" class="assistant" aria-labelledby="assistant-heading">
    <h2 id="assistant-heading">${title}</h2>
    ${text}
    <p id="assistant-status" role="status">Connecting the assistant… If this message stays, it could not load. The rest of the page still works.</p>
    <div id="agent-app">
      <div data-ns-slot="header"></div>
      <div class="assistant-panels"><div data-ns-slot="chat"></div><div data-ns-slot="agents"></div></div>
      <div data-ns-slot="settings"></div>
    </div>
  </section>`;
const head = (title) => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>`;
const MADE_UP = "This is a made-up company with made-up bookings, built to show how independent sites work together. Nothing is really booked or charged.";

async function finish(folder, network, colour, extra) {
  await cp(`${official}runtime`, `${folder}/runtime`, { recursive: true });
  for (const [name, text] of Object.entries(hosting(network === "wayfold_tours" ? BRIDGE_FILES.filter((file) => file.startsWith("runtime/")) : BRIDGE_FILES))) await writeFile(`${folder}/${name}`, text);
  await writeFile(`${folder}/links.json`, `${JSON.stringify({ version: 1, networks: { [network]: {} } }, null, 2)}\n`);
  await writeFile(`${folder}/assistant.css`, assistantCss.replaceAll("#14181b", colour).replace(/--ns-font: .*;/, `--ns-font: ${extra.face};`));
  await writeFile(`${folder}/site.js`, (extra.site ?? siteJs.replace(GREETING, () => `static GREETING = ${JSON.stringify(extra.greeting)};`)));
  const built = spawnSync(process.execPath, [`${official}scripts/build_network.mjs`, `${folder}/${network}.hocon`, "--manifest", `${folder}/agent-manifest.json`], { encoding: "utf8" });
  console.log(`== ${network}: exit ${built.status}\n${built.stdout}${built.stderr}`);
  if (built.status) process.exitCode = 1;
}

for (const [key, s] of Object.entries(SUPPLIERS)) {
  const folder = out(`sites/${key}`);
  await mkdir(`${folder}/js`, { recursive: true });
  await cp(here("kit/js"), `${folder}/js`, { recursive: true });
  await cp(here("kit/bridge"), `${folder}/bridge`, { recursive: true });
  await cp(here("kit/site-actions.js"), `${folder}/site-actions.js`);
  await cp(here(`suppliers/rules/${key}.js`), `${folder}/js/rules.js`);
  await writeFile(`${folder}/js/company.js`, `// Written by build.mjs from suppliers/definitions.mjs.\nexport const COMPANY = ${JSON.stringify({ name: s.name, thing: s.thing, things: s.things, place: key })};\n// The pages that may open change.html and hear its answer.\nexport const CALLERS = ${JSON.stringify([addresses.tour])};\n`);
  await writeFile(`${folder}/style.css`, `:root{${s.css}}\n${await readFile(here("kit/supplier.css"), "utf8")}`);
  await writeFile(`${folder}/index.html`, `${head(`${s.name}: ${s.heading.toLowerCase()}`)}
<link rel="stylesheet" href="assistant.css">
<link rel="stylesheet" href="style.css">
</head>
<body>
<header class="stage">
  <canvas id="picture" aria-hidden="true"></canvas><div id="flat" class="flat" aria-hidden="true"></div>
  <button type="button" id="pause" aria-pressed="false" aria-label="Pause the picture">❚❚</button>
  <div class="who"><p class="name">${s.name.replace("&", "&amp;")}</p><p class="strap">${s.strap}</p></div>
</header>
<main>
  <div class="intro"><h1>Today’s book for groups</h1><p>Staff view of a made-up company. Press a time to give it away, then see what the tour page does.</p></div>
  <details class="more"><summary>About us and our rules</summary><p>${s.about}</p><p>${s.rule} The tour group’s booking here is ${s.booking}.</p></details>
  <details class="switch"><summary>For judges: a demo control</summary><label><input type="checkbox" id="other-time"> <span>Make this company’s window confirm a different time from the one asked for. The tour page should then refuse the receipt.</span></label></details>
  <div class="fields"><label>Date <input id="date" type="date"></label><label>People <input id="people" type="number" min="1" max="200" inputmode="numeric"></label></div>
  <p id="message" role="status"></p>
  <ul id="times"></ul>
  ${assistant("Ask about a group booking", `<p>It can look up other times for a booking. A change is confirmed in a window on this site, by a person.</p>
    <p>Your messages and the times it finds go to the AI provider you choose below.</p>`)}
  <p class="note">${MADE_UP}</p>
</main>
<script type="module" src="js/free-model.js"></script>
<script type="module" src="js/page.js"></script>
<script type="module" src="site.js"></script>
</body>
</html>
`);
  await writeFile(`${folder}/change.html`, `${head(`${s.name}: confirm a change`)}
<meta name="robots" content="noindex">
<link rel="stylesheet" href="style.css">
</head>
<body class="window">
<header class="stage">
  <canvas id="picture" aria-hidden="true"></canvas><div id="flat" class="flat" aria-hidden="true"></div>
  <button type="button" id="pause" aria-pressed="false" aria-label="Pause the picture">❚❚</button>
  <p class="name">${s.name.replace("&", "&amp;")}</p>
</header>
<main>
  <p id="big" class="big" aria-hidden="true"></p>
  <h1 id="title" tabindex="-1">${s.heading}</h1>
  <p id="text" role="status">This window opens from the page of the company that runs your tour. Go back there and choose the change to confirm.</p>
  <p id="buttons" class="buttons" hidden><button type="button" id="yes" class="main"></button><button type="button" id="no">Keep the old time</button></p>
  <p class="buttons"><button type="button" id="close">Close this window</button></p>
  <p class="note">${MADE_UP}</p>
</main>
<script type="module" src="js/change.js"></script>
</body>
</html>
`);
  const samples = ["We are 32 people today. What can you offer from 15:00?", "Why can't we come at a time you refused?", "Can you book a new group for me?"];
  await writeFile(`${folder}/${s.network}.hocon`, supplierHocon(s, samples));
  await writeFile(`${folder}/agent-manifest.json`, `${JSON.stringify(manifest({ brand: s.name, network: s.network, agent: s.agent, description: `Other ${s.things} for a booked group.`, samples, peers: [], tools: ["find_times", "find_other_ways"], colour: s.css.match(/--main:(#\w+)/)[1] }), null, 2)}\n`);
  await finish(folder, s.network, s.css.match(/--main:(#\w+)/)[1], { face: s.css.match(/--face:([^;]+)/)[1], greeting: `Tell me the date, how many you are and the earliest time that helps. I'll look up which ${s.things} we can still offer.` });
}

// The files the tour page shares with the company sites.
for (const file of ["free-model.js", "hologram.js", "shapes.js"]) await cp(here(`kit/js/${file}`), out(`tour/js/${file}`));
const partners = Object.fromEntries(Object.entries(SUPPLIERS).map(([key, s]) => [key, { name: s.name, url: `${addresses[key]}/${s.network}`, home: `${addresses[key]}/`, change: `${addresses[key]}/change.html`, thing: s.thing, booking: s.booking }]));
await writeFile(out("tour/js/partners.js"), `// Written by build.mjs from addresses.json and suppliers/definitions.mjs.\nexport const PARTNERS = ${JSON.stringify(partners, null, 2)};\n`);
const samples = ["Our flight landed three hours late. What still works today?", "We landed at 14:10. Ask everyone what they can do", "No long walk today, and back at the hotel by 20:30", "The museum said no. What now?", "Cancel the whole tour and refund everyone"];
await writeFile(out("tour/wayfold_tours.hocon"), tourHocon(partners, samples));
await writeFile(out("tour/agent-manifest.json"), `${JSON.stringify(manifest({ brand: "Wayfold Tours", network: "wayfold_tours", agent: "tour_desk", description: "Puts a delayed group's day back together.", samples, peers: Object.keys(SUPPLIERS).map((k) => addresses[k]), tools: ["get_day", "set_landing", "rebuild_day", "set_wishes", "choose_option", ...Object.keys(SUPPLIERS).map((k) => `get_${k}_question`)], colour: "#17060a" }), null, 2)}\n`);
await writeFile(out("tour/index.html"), (await readFile(here("kit/tour.html"), "utf8")).replace("<!-- assistant -->", () => assistant("Ask in your own words", `<p>It asks the four companies for you, after you agree to the exact words. It cannot confirm anything: you do that, in each company’s own window.</p>
    <p class="small">Your messages and this page’s times go to the AI provider you choose below. Your private note never does.</p>`)));
const tourSite = siteJs.replace(GREETING, () => `static GREETING = ${JSON.stringify("Tell me when you landed. I'll ask the coach, the museum, the restaurant and the hotel what they can still do, and put the day back together.")};`)
  .replace("export class AssistantMount {", () => `import { SharedConsent } from "./js/shared-consent.js";\n\nexport class AssistantMount {`)
  .replace("    const answer = AssistantMount.defaultConsent(info);", () => "    // One card can ask for all four companies at once. Anything it did not show gets a card of its own,\n    // with its whole text and no \"always allow\".\n    const answer = SharedConsent.answer(info, document.querySelector(\"#ns-msgs\"));");
if (!tourSite.includes("SharedConsent.answer") || !tourSite.includes("import { SharedConsent }")) throw new Error("site.js changed: the shared card was not added.");
await finish(out("tour"), "wayfold_tours", "#17060a", { face: '"Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif', site: tourSite });
