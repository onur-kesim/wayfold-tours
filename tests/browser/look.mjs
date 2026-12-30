// The look of the five sites: node tests/browser/look.mjs <screenshot folder>
// Words on the first screen, the consent card on a low screen, contrast on every page, a phone,
// less motion, and a browser that cannot draw the picture at all.
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { startChrome, wait } from "./chrome.mjs";
const [shots] = process.argv.slice(2);
await mkdir(shots, { recursive: true });
const TOUR = "http://127.0.0.1:8490/", SITES = { coach: 8491, museum: 8492, restaurant: 8493, hotel: 8494 };
const WORDS = `(()=>{let n=0;const w=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);while(w.nextNode()){const e=w.currentNode.parentElement,t=w.currentNode.textContent.trim(),r=e.getBoundingClientRect();if(!t||/SCRIPT|STYLE/.test(e.tagName)||e.closest(".sr-only")||!e.checkVisibility({visibilityProperty:true,opacityProperty:true})||r.bottom<=0||r.top>=innerHeight||r.right<=0||r.left>=innerWidth)continue;n+=t.split(/\\s+/).length}return n})()`;
// Contrast of each piece of text to what is right behind it. A word over the picture has an edge
// in the field's colour; the edge is what surrounds the letters, so that is what is compared.
const LOW = `(()=>{const lum=(c)=>{const f=(v)=>{v/=255;return v<=.03928?v/12.92:((v+.055)/1.055)**2.4};return .2126*f(c[0])+.7152*f(c[1])+.0722*f(c[2])},rgb=(t)=>t.match(/[\\d.]+/g).map(Number),low=[];let n=0;
const w=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);while(w.nextNode()){const e=w.currentNode.parentElement,t=w.currentNode.textContent.trim();if(!t||!e.checkVisibility({visibilityProperty:true})||e.closest(".sr-only,script,style")||(e.closest("#agent-app")&&!e.closest(".shared-consent,.own-consent")))continue;
const s=getComputedStyle(e);let back=null;for(let p=e;p&&!back;p=p.parentElement){const c=rgb(getComputedStyle(p).backgroundColor);if(c.length<4||c[3]===1)back=c}back??=[255,255,255];
const over=e.closest(".stage"),edge=parseFloat(s.webkitTextStrokeWidth)>0?rgb(s.webkitTextStrokeColor):null;
let solid=false;for(let p=e;p&&p!==over;p=p.parentElement){const c=rgb(getComputedStyle(p).backgroundColor);if(c.length<4||c[3]===1)solid=true}
if(over&&!solid&&!edge)low.push(t.slice(0,30)+" has no edge");
const [a,b]=[lum(rgb(s.color)),lum(over&&!solid&&edge?edge:back)].sort((x,y)=>y-x),r=(a+.05)/(b+.05);n+=1;if(r<4.5)low.push(t.slice(0,30)+" "+r.toFixed(2))}return {n,low}})()`;
const NAMELESS = `[...document.querySelectorAll("button,a[href],input,textarea,select,summary")].filter(e=>e.checkVisibility()&&!e.closest("#agent-app")).filter(e=>!(e.getAttribute("aria-label")||e.textContent.trim()||e.labels?.length)).length`;
const MOVING = `document.getAnimations().filter(a=>a.playState==="running").length`;
const report = {};
const open = async (chrome, url, [w, h], calm = false) => {
  const page = await chrome.open("about:blank");
  await page.send("Page.bringToFront");
  await page.send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 1, mobile: w < 600 });
  if (calm) await page.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  await page.send("Page.navigate", { url });
  await page.until('document.readyState === "complete" && !!(document.querySelector("#day li, #times li") || document.querySelector("#title"))', url);
  if (url === TOUR) await page.until('/needs your AI/.test(document.querySelector("#assistant-status")?.textContent)', "assistant loaded");
  await wait(2200);
  return page;
};
const over = (page, w) => page.run(`document.documentElement.scrollWidth - ${w}`);
const story = async (page) => {
  await page.run('document.querySelector("#demo").click()');
  await page.until('!!document.querySelector("#ns-msgs .shared-consent [data-d=allow]")', "the card");
  await wait(900);
};
const allow = async (page) => {
  await page.run('document.querySelector("#ns-msgs .shared-consent [data-d=allow]").click()');
  await page.until('document.querySelector("#ns-msgs").innerText.includes("The new day is on the page")', "the day");
};
const chrome = await startChrome("look");
try {
  // --- The first screen, and the card on a low screen ---
  let page = await open(chrome, TOUR, [1280, 800]);
  report.words = await page.run(WORDS);
  assert.ok(report.words <= 45, `${report.words} words on the first screen`);
  await page.shot(join(shots, "look1_first_screen.png"));
  assert.deepEqual((await page.run(LOW)).low, [], "first screen");
  page.close();
  page = await open(chrome, TOUR, [1280, 585]);
  await story(page);
  report.card = await page.run(`(()=>{const c=document.querySelector("#ns-msgs .shared-consent"),b=c.querySelector("[data-d=allow]").getBoundingClientRect(),hit=document.elementFromPoint(b.x+b.width/2,b.y+b.height/2);return {texts:[...c.querySelectorAll(".shared-consent-text")].map(e=>e.textContent),reachable:hit?.dataset?.d==="allow"}})()`);
  assert.equal(report.card.texts.length, 4);
  for (const text of report.card.texts) assert.match(text, /^32 people, \d{4}-\d\d-\d\d: which .+ until when, and at what fee\?$/);
  assert.equal(report.card.reachable, true, "the card's button is not on a low screen");
  await page.shot(join(shots, "look2_card_low_screen.png"));
  await allow(page);
  // Every stop in turn: its colour, with all the words over it.
  report.fields = {};
  await page.run('document.querySelector("#dock-close").click()');
  for (const stop of ["coach", "museum", "walk", "hotel", "restaurant"]) {
    await page.run(`import("/js/page.js").then(({App})=>{App.still=true;App.look("${stop}")})`);
    await wait(1800);
    const { n, low } = await page.run(LOW);
    assert.deepEqual(low, [], `words over ${stop}`);
    report.fields[stop] = n;
    await page.shot(join(shots, `look3_${stop}.png`));
  }
  report.fps = await page.run('import("/js/page.js").then(({App})=>App.picture.fps)');
  report.drawnBy = await page.run('(()=>{const g=document.createElement("canvas").getContext("webgl2"),e=g?.getExtension("WEBGL_debug_renderer_info");return e?g.getParameter(e.UNMASKED_RENDERER_WEBGL):"unknown"})()');
  if (!/SwiftShader/.test(report.drawnBy)) assert.ok(report.fps >= 45, `${report.fps} frames a second`);
  assert.deepEqual(page.errors, []);
  page.close();
  // --- The four companies, their window, and the page for builders, wide and on a phone ---
  report.pages = {};
  for (const [name, url] of [...Object.entries(SITES).flatMap(([k, p]) => [[k, `http://localhost:${p}/`], [`${k} window`, `http://localhost:${p}/change.html`]]), ["builders", `${TOUR}builders.html`]]) for (const size of [[1280, 800], [375, 812]]) {
    const p = await (name === "builders" ? (async () => { const b = await chrome.open(url); await b.send("Emulation.setDeviceMetricsOverride", { width: size[0], height: size[1], deviceScaleFactor: 1, mobile: size[0] < 600 }); await wait(900); return b; })() : open(chrome, url, size));
    await p.run('document.querySelectorAll("details").forEach(d=>{d.open=true})');
    const { n, low } = await p.run(LOW);
    assert.deepEqual(low, [], `${name} at ${size[0]}`);
    assert.equal(await p.run(NAMELESS), 0, `${name}: a control without a name`);
    assert.ok((await over(p, size[0])) <= 0, `${name} is too wide at ${size[0]}`);
    assert.deepEqual(p.errors, [], name);
    report.pages[`${name} ${size[0]}`] = n;
    await p.shot(join(shots, `look4_${name.replace(" ", "_")}_${size[0]}.png`));
    await p.send("Page.navigate", { url: "about:blank" });
    p.close();
  }
  // --- Hard states at many sizes: nothing on the first screen covers anything else or leaves it ---
  const CLASH = `(()=>{const names=[".brand",".corner","#scripted","#news","#left-out","#wishes","#summary","#headline",".acts",".when"],boxes=names.map(n=>{const e=document.querySelector(n);if(!e||!e.checkVisibility({visibilityProperty:true})||!e.textContent.trim())return null;const g=document.createRange();g.selectNodeContents(e);const r=n===".when"||n==="#headline"||n==="#summary"?g.getBoundingClientRect():e.getBoundingClientRect();return [n,r.left,r.top+scrollY,r.right,r.bottom+scrollY]}).filter(Boolean),bad=[];
for(const [n,l,t,r,b] of boxes){if(l<-1||t<-1||r>document.documentElement.clientWidth+1)bad.push(n+" leaves the screen "+[l,t,r].map(Math.round))}
for(let i=0;i<boxes.length;i++)for(let j=i+1;j<boxes.length;j++){const a=boxes[i],c=boxes[j];const x=Math.min(a[3],c[3])-Math.max(a[1],c[1]),y=Math.min(a[4],c[4])-Math.max(a[2],c[2]);if(x>3&&y>6&&a[0]+c[0]!=="#summary#headline")bad.push(a[0]+" covers "+c[0]+" by "+Math.round(x)+"x"+Math.round(y))}
const talk=document.body.classList.contains("talking")&&innerWidth>=960?document.querySelector("#dock").getBoundingClientRect().left:innerWidth;for(const [n,l,,r] of boxes)if(r>talk+1)bad.push(n+" is under the panel");
return bad})()`;
  const DAY = (code) => `import("/js/page.js").then(({App})=>{App.change(()=>{const d=App.day;${code}});return 1})`;
  report.hard = 0;
  for (const size of [[1280, 585], [1366, 625], [1440, 900], [1536, 703], [900, 700], [768, 1024], [375, 667], [1920, 1080]]) {
    page = await open(chrome, TOUR, size);
    const look = async (state) => {
      for (const talking of [false, true]) {
        await page.run(`import("/js/page.js").then(({App})=>App.talk(${talking}))`);
        await wait(700);
        if (talking && size[0] < 960) continue;
        assert.deepEqual(await page.run(CLASH), [], `${state}${talking ? ", panel open" : ""}, at ${size.join("x")}`);
        report.hard += 1;
      }
      if (size[0] === 1280 || size[0] === 375) await page.shot(join(shots, `look7_${state.replace(/\W+/g, "_")}_${size[0]}.png`));
    };
    await look("late");
    await page.run(DAY('for(const k of ["coach","museum","restaurant","hotel"])d.noteAsked(k);d.rebuild({})'));
    assert.match(await page.run('document.querySelector("#summary").textContent'), /did not answer/);
    await look("nobody answers");
    await story(page); await allow(page);
    await look("new day");
    await page.run(DAY('d.refuse("coach",d.change("coach"),"The driver is ill and the only other coach is in the garage until tomorrow morning")'));
    assert.match(await page.run('document.querySelector("#said").textContent'), /^Brindle Coaches said no/, "a no is not announced");
    await look("a no");
    await page.run(DAY('d.setWishes({keep:["museum","walk","dinner"],back_by:"18:30",dinner_by:"18:00",max_fee_usd:0,museum_min_min:90})'));
    assert.equal(await page.run('document.querySelector("#headline").textContent'), "No day fits");
    await look("wishes that leave no day");
    page.close();
  }
  // The dial waits while somebody points at it, and paused it still shows the place that was asked for.
  page = await open(chrome, TOUR, [1280, 800]);
  await story(page); await allow(page); await page.run('document.querySelector("#dock-close").click()');
  await page.run('document.querySelector("#tags .tag:not(.now)").focus()');
  const at = () => page.run('import("/js/page.js").then(({App})=>App.at)');
  const before = await at(); await wait(6000);
  assert.equal(await at(), before, "the dial turned while a time on it had the focus");
  assert.equal(await page.run('document.activeElement.classList.contains("tag")'), true, "the focus was lost");
  await page.run('document.activeElement.blur(); document.querySelector("#pause").click(); import("/js/page.js").then(({App})=>App.look("hotel"))'); await wait(500);
  assert.equal(await page.run('import("/js/page.js").then(({App})=>App.picture.to==="hotel"&&App.picture.k===1)'), true, "paused, it shows the wrong place");
  // The browser takes the picture away and gives it back.
  await page.run('window.lose=document.querySelector("#picture").getContext("webgl2").getExtension("WEBGL_lose_context");lose.loseContext()'); await wait(400);
  assert.equal(await page.run('document.documentElement.classList.contains("no-hologram")&&!!document.querySelector("#flat svg")'), true, "no sign after the picture was lost");
  await page.run('lose.restoreContext()'); await wait(900);
  assert.equal(await page.run('!document.documentElement.classList.contains("no-hologram")&&import("/js/page.js").then(({App})=>App.picture.ready)'), true, "the picture did not come back");
  assert.deepEqual(page.errors, []);
  page.close();
  // --- A phone, all the way ---
  page = await open(chrome, TOUR, [375, 812]);
  report.phone = [await over(page, 375)];
  await story(page); report.phone.push(await over(page, 375)); await page.shot(join(shots, "look5_phone_card.png"));
  await allow(page); await page.run('document.querySelector("#dock-close").click()'); await wait(900);
  report.phone.push(await over(page, 375)); await page.shot(join(shots, "look5_phone_day.png"));
  assert.ok(report.phone.every((v) => v <= 0), `phone: ${report.phone}`);
  assert.deepEqual((await page.run(LOW)).low, [], "phone, new day");
  page.close();
  // --- Less motion: nothing moves by itself, and the story still ends ---
  page = await open(chrome, TOUR, [1280, 800], true);
  const still = async () => [await page.run(MOVING), await page.run('new Promise(done=>import("/js/page.js").then(({App})=>{const p=App.picture;let n=0;const f=p.frame.bind(p);p.frame=(t)=>{n+=1;f(t)};setTimeout(()=>{delete p.frame;done(n)},1200)}))')];
  report.calm = [await still()];
  await story(page); await allow(page); await wait(600);
  report.calm.push(await still());
  assert.ok(report.calm.every(([moving, frames]) => moving === 0 && frames <= 1), `moves by itself: ${JSON.stringify(report.calm)}`);
  // The pause button does the same for everybody else.
  page.close();
  page = await open(chrome, TOUR, [1280, 800]);
  await page.run('document.querySelector("#pause").click()'); await wait(400);
  report.paused = (await still())[1];
  assert.ok(report.paused <= 1, `${report.paused} frames while paused`);
  page.close();
} finally { chrome.stop(); }
// --- A browser that cannot draw the picture ---
const flat = await startChrome("lookflat", ["--disable-gpu", "--disable-software-rasterizer", "--disable-3d-apis"]);
try {
  const page = await open(flat, TOUR, [1280, 800]);
  assert.equal(await page.run('document.documentElement.classList.contains("no-hologram") && !!document.querySelector("#flat svg")'), true, "no drawn sign without the picture");
  await story(page); await allow(page);
  await page.run('document.querySelector("#dock-close").click()'); await wait(800);
  assert.deepEqual((await page.run(LOW)).low, [], "without the picture");
  await page.shot(join(shots, "look6_no_picture.png"));
  report.withoutPicture = await page.run('document.querySelector("#headline").textContent');
  assert.deepEqual(page.errors, []);
} finally { flat.stop(); }
console.log(JSON.stringify({ ok: true, ...report }, null, 1));
