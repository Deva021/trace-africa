import { readFileSync } from "node:fs";
import process from "node:process";
const node = readFileSync(new URL("../.nvmrc", import.meta.url), "utf8").trim();
const manifest = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
const npm = manifest.packageManager.replace(/^npm@/, "");
const actualNode = process.version.replace(/^v/, "");
const actualNpm = process.env.npm_config_user_agent?.match(/npm\/([^ ]+)/)?.[1] ?? null;
if (actualNode !== node) { console.error(`Node version mismatch: expected ${node}, got ${actualNode}`); process.exitCode = 1; }
if (actualNpm && actualNpm !== npm) { console.error(`npm version mismatch: expected ${npm}, got ${actualNpm}`); process.exitCode = 1; }
if (!process.exitCode) console.log(`Node ${node} OK${actualNpm ? `; npm ${actualNpm} OK` : "; verify npm with npm --version"}`);
