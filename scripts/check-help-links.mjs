// Checks the Admin's links to the help site (src/utilities/help.ts):
//   1. every page in the menu (src/components/Layout/Menu.tsx) is in
//      PAGE_HELP, so the top bar's "?" has somewhere chosen to go;
//   2. every help address the Admin uses is live on help.roundware.app.
// Run: node scripts/check-help-links.mjs   (--offline skips step 2)
// Needs Node 22.18+ or 23.6+, which read help.ts without building it.
import { readFileSync } from "node:fs";
import { HELP, HELP_SITE, PAGE_HELP } from "../src/utilities/help.ts";

const problems = [];

// 1. Menu pages. Items are written resource("assets", …), page("key",
//    "Label", "path", …) or { …, path: "/team", … }.
const menu = readFileSync(new URL("../src/components/Layout/Menu.tsx", import.meta.url), "utf8");
const pages = new Set();
for (const m of menu.matchAll(/resource\("([^"]+)"/g)) pages.add(m[1]);
for (const m of menu.matchAll(/page\("[^"]+",\s*"[^"]+",\s*"([^"]*)"/g)) pages.add(m[1].split("/")[0]);
for (const m of menu.matchAll(/path:\s*"\/([^"/]*)"/g)) pages.add(m[1]);
if (pages.size < 20) problems.push(`Found only ${pages.size} menu pages: has Menu.tsx changed shape?`);
for (const p of pages) {
  if (!(p in PAGE_HELP)) problems.push(`Menu page "${p}" has no help in PAGE_HELP`);
}
for (const [p, h] of Object.entries(PAGE_HELP)) {
  if (!(h in HELP)) problems.push(`PAGE_HELP["${p}"] names "${h}", which isn't in HELP`);
}

// 2. Live help pages.
if (!process.argv.includes("--offline")) {
  await Promise.all(
    Object.entries(HELP).map(async ([name, path]) => {
      const res = await fetch(HELP_SITE + path, { redirect: "manual" });
      if (res.status !== 200) problems.push(`${name}: ${HELP_SITE + path} answered ${res.status}`);
    })
  );
}

if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}
console.log(
  `Help links fine: ${pages.size} menu pages mapped` +
    (process.argv.includes("--offline") ? "." : `, ${Object.keys(HELP).length} help pages live.`)
);
