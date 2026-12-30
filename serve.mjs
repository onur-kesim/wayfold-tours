// Serves the five sites on this machine: node serve.mjs   (Ctrl+C stops all five)
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
const here = (path) => fileURLToPath(new URL(path, import.meta.url));
const script = here("vendor/agentify-website/scripts/serve_site.mjs");
const children = Object.entries(JSON.parse(readFileSync(here("addresses.json"), "utf8"))).map(([key, address]) => {
  const { hostname, port } = new URL(address);
  return spawn(process.execPath, [script, here(key === "tour" ? "tour" : `sites/${key}`), "--port", port, "--open-as", hostname], { stdio: "inherit" });
});
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => { for (const child of children) child.kill(); process.exit(); });
