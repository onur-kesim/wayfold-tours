// A small driver for headless Chrome, for our own end-to-end test.
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
export const wait = (ms) => new Promise((done) => setTimeout(done, ms));

/**
 * A proxy that lets nothing through and keeps the name of every host Chrome asks it for.
 * Chrome does not use a proxy for this computer's own addresses, so the list holds exactly
 * the requests that would have left the computer.
 */
export async function countingProxy() {
  const hosts = [];
  const server = createServer((request, response) => { hosts.push(new URL(request.url).host); response.writeHead(502).end(); });
  server.on("connect", (request, socket) => { hosts.push(request.url); socket.on("error", () => {}); socket.end("HTTP/1.1 502 Bad Gateway\r\n\r\n"); });
  server.on("clientError", (error, socket) => socket.destroy());
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  return { hosts, args: [`--proxy-server=http://127.0.0.1:${server.address().port}`, "--disable-background-networking", "--disable-component-update", "--disable-sync", "--disable-default-apps"], close: () => server.close() };
}

// One folder per test, used again by every run, so the disk does not fill up. Private mode starts each run with nothing stored.
const PROFILES = process.env.WAYFOLD_PROFILES ?? join(tmpdir(), "wayfold-tests");
const LEAN = ["--incognito", "--disable-extensions", "--disable-default-apps", "--disable-component-update", "--disable-background-networking", "--disable-sync", "--disable-features=OptimizationHints,OptimizationGuideModelDownloading,OptimizationTargetPrediction", "--disk-cache-size=20000000"];

export async function startChrome(name, more = []) {
  if (!/^[a-z]+$/.test(name)) throw new Error(`A profile is a short name, not a path: ${name}`);
  const profile = join(PROFILES, name);
  await mkdir(profile, { recursive: true });
  // The port in this file is from the run before.
  await writeFile(join(profile, "DevToolsActivePort"), "");
  const process_ = spawn(process.env.CHROME ?? "C:/Program Files/Google/Chrome/Application/chrome.exe", ["--headless=new", `--user-data-dir=${profile}`, "--remote-debugging-port=0", "--no-first-run", "--window-size=1280,1000", ...LEAN, ...more, "about:blank"], { stdio: "ignore" });
  let port;
  for (let i = 0; !port && i < 50; i += 1) {
    await wait(200);
    port = await readFile(join(profile, "DevToolsActivePort"), "utf8").then((t) => t.split("\n")[0], () => null);
  }
  const base = `http://127.0.0.1:${port}/json`;
  const targets = async () => (await fetch(base)).json();
  const attach = async (target) => {
    const socket = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((open) => { socket.onopen = open; });
    let id = 0;
    const waiting = new Map();
    const errors = [];
    socket.onmessage = ({ data }) => {
      const m = JSON.parse(data);
      if (m.method === "Runtime.exceptionThrown") errors.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
      waiting.get(m.id)?.(m);
    };
    const send = (method, params = {}) => new Promise((done) => { id += 1; waiting.set(id, (m) => done(m.result ?? m)); socket.send(JSON.stringify({ id, method, params })); });
    const run = async (expression) => {
      const answer = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true, userGesture: true });
      if (answer.exceptionDetails) throw new Error(answer.exceptionDetails.exception?.description ?? "page error");
      return answer.result?.value;
    };
    const until = async (expression, what) => {
      for (let i = 0; i < 225; i += 1) { if (await run(expression).catch(() => false)) return; await wait(200); }
      throw new Error(`Timed out: ${what}. Page: ${await run("document.body.innerText.slice(0, 1800) + '\\n...\\n' + (document.querySelector('#ns-msgs')?.innerText.slice(-1500) ?? '')")}. Errors: ${errors.join(" | ")}`);
    };
    // A screenshot must not stop a test: Chrome sometimes never answers for a tab in the background.
    const shot = async (file) => {
      await send("Page.bringToFront");
      await wait(350);
      const image = await Promise.race([send("Page.captureScreenshot", { format: "png" }), wait(15000)]);
      if (image?.data) await writeFile(file, Buffer.from(image.data, "base64"));
      else console.error(`No screenshot for ${file}`);
    };
    await send("Page.enable");
    await send("Runtime.enable");
    return { send, run, until, shot, errors, close: () => socket.close() };
  };
  const open = async (url) => attach(await (await fetch(`${base}/new?${url}`, { method: "PUT" })).json());
  const popup = async (part) => {
    for (let i = 0; i < 225; i += 1) {
      const found = (await targets()).find((t) => t.type === "page" && t.url.includes(part));
      if (found) return { page: await attach(found), target: found };
      await wait(200);
    }
    throw new Error(`No window opened at ${part}`);
  };
  // A window opened under the same name within milliseconds of the close can get the closing one (measured: 3 of 25, and 0 of 25 after a second).
  const closeTarget = async (target) => { await fetch(`${base}/close/${target.id}`); await wait(1000); };
  return { targets, attach, open, popup, closeTarget, stop: () => process_.kill() };
}
