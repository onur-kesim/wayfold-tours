// The panel's ✕ must stay in sight, and work, however far the talk has scrolled.
//   node tests/browser/closebutton.mjs [picture folder]
import assert from "node:assert/strict";
import { join } from "node:path";
import { startChrome, wait } from "./chrome.mjs";
const [shots] = process.argv.slice(2);
const chrome = await startChrome("closebutton");
try {
  for (const [name, width, height] of [["wide", 1280, 720], ["low", 1366, 600], ["phone", 390, 844]]) {
    const page = await chrome.open(process.env.SITE ?? "http://127.0.0.1:8490/");
    await page.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
    const click = (sel) => page.run(`document.querySelector(${JSON.stringify(sel)}).click()`);
    /** Where the ✕ is, whether a person can press it, and what of the panel is behind it. */
    const cross = () => page.run(`(()=>{const b=document.querySelector("#dock-close"),d=document.querySelector("#dock"),r=b.getBoundingClientRect(),q=d.getBoundingClientRect();return {top:Math.round(r.top-q.top-d.clientTop),right:Math.round(q.left+d.clientWidth-r.right),w:r.width,h:r.height,scrolled:Math.round(d.scrollTop),seen:document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)===b}})()`);
    await page.until('/needs your AI/.test(document.querySelector("#assistant-status")?.textContent)', "loaded");
    await click("#demo");
    await page.until('!!document.querySelector("#ns-msgs .shared-consent [data-d=allow]")', "the card");
    await click("#ns-msgs .shared-consent [data-d=allow]");
    await page.until('document.querySelector("#ns-msgs").innerText.includes("The new day is on the page")', "the new day");
    await click("#demo-halves");
    await page.until('!!document.querySelector("#ns-msgs .own-consent [data-d=allow]")', "the museum question");
    await wait(900);
    const asked = await cross();
    // The ✕ must not lie on the words of the card that waits for a yes.
    const covers = await page.run('(()=>{const b=document.querySelector("#dock-close").getBoundingClientRect(),c=document.querySelector("#ns-msgs .own-consent").getBoundingClientRect();return b.bottom>c.top&&b.top<c.bottom&&b.right>c.left&&b.left<c.right})()');
    await click("#ns-msgs .own-consent [data-d=allow]");
    await page.until('document.querySelector("#ns-msgs").innerText.includes("planned again with it, as two halves")', "two halves");
    await wait(900);
    const after = await cross();
    if (shots) await page.shot(join(shots, `closebutton_${name}.png`));
    await page.run('document.querySelector("#dock").scrollTop=0'); await wait(200);
    const top = await cross();
    console.log(name, JSON.stringify({ asked, covers, after, top }));
    for (const at of [asked, after, top]) { assert.ok(at.seen, `${name}: the ✕ is out of sight`); assert.equal(at.top, 11); assert.equal(at.right, 13); assert.deepEqual([at.w, at.h], [44, 44]); }
    assert.ok(after.scrolled > 0, `${name}: the talk did not scroll, so this proves nothing`);
    assert.equal(covers, false, `${name}: the ✕ lies on the waiting card`);
    const { x, y } = await page.run('(()=>{const r=document.querySelector("#dock-close").getBoundingClientRect();return {x:r.x+22,y:r.y+22}})()');
    for (const type of ["mousePressed", "mouseReleased"]) await page.send("Input.dispatchMouseEvent", { type, x, y, button: "left", clickCount: 1 });
    await wait(700);
    assert.equal(await page.run('document.body.classList.contains("talking")'), false, `${name}: the ✕ did not close the panel`);
    assert.deepEqual(page.errors, []);
    page.close();
  }
  console.log("PASS");
} finally { chrome.stop(); }
