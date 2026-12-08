#!/usr/bin/env node
"use strict";

const fs = require("fs");
const path = require("path");

const CLIENT_FILE = path.resolve(__dirname, "..", "src", "core", "FcaClient.ts");
const OUT_FILE = path.resolve(__dirname, "..", "docs", "api", "generated-methods.md");

const source = fs.readFileSync(CLIENT_FILE, "utf8");
const methodRegex = /^\s+public\s+(async\s+)?([a-zA-Z0-9_]+)(<[^>]+>)?\(([^)]*)\):\s*([^\n{]+)/gm;

const rows = [];
let match;
while ((match = methodRegex.exec(source)) !== null) {
  const name = match[2];
  if (name === "constructor") continue;
  const generics = match[3] || "";
  const params = match[4].replace(/\s+/g, " ").trim();
  const ret = match[5].trim();
  rows.push({ name, signature: `${name}${generics}(${params})`, ret });
}

const lines = [
  "# All `FcaClient` Methods (Auto-Generated)",
  "",
  "> This page is automatically generated from `src/core/FcaClient.ts` via `npm run docs:gen`.",
  "",
  `Total public methods: **${rows.length}**`,
  "",
  "| Method | Signature | Return Type |",
  "| :--- | :--- | :--- |",
  ...rows.map(
    (r) =>
      `| \`${r.name}\` | \`${r.signature.replace(/\|/g, "\\|")}\` | \`${r.ret.replace(/\|/g, "\\|")}\` |`
  ),
  "",
];

fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });
fs.writeFileSync(OUT_FILE, lines.join("\n"), "utf8");
process.stdout.write(`Generated ${OUT_FILE} (${rows.length} methods).\n`);
