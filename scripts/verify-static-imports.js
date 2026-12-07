#!/usr/bin/env node
"use strict";

const fs = require("fs");
const path = require("path");

const SRC_DIR = path.resolve(__dirname, "..", "src");
const LOGGER_FILE = path.normalize(path.join(SRC_DIR, "logger", "Logger.ts"));

const violations = [];

function walk(dir) {
  if (!fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(full);
    } else if (entry.isFile() && /\.(ts|js|cjs|mjs)$/.test(entry.name)) {
      checkFile(full);
    }
  }
}

function checkFile(filePath) {
  const content = fs.readFileSync(filePath, "utf8");
  const lines = content.split(/\r?\n/);
  const relPath = path.relative(path.resolve(__dirname, ".."), filePath);
  const isLogger = path.normalize(filePath) === LOGGER_FILE;

  let hasReaddirSync = false;
  let hasDynamicRequire = false;

  lines.forEach((line, idx) => {
    const trimmed = line.trim();
    if (trimmed.startsWith("//") || trimmed.startsWith("*")) return;

    const lineNum = idx + 1;

    // 1. Dynamic ESM import(...)
    if (/\bimport\s*\(/.test(line)) {
      violations.push(`${relPath}:${lineNum} — Forbidden dynamic import()`);
    }

    // 2. readdirSync + dynamic require
    if (/\breaddirSync\s*\(/.test(line)) {
      hasReaddirSync = true;
    }
    if (/\brequire\s*\([^'"]/.test(line)) {
      hasDynamicRequire = true;
    }

    // 3. Disk writes in src/
    if (/\bwriteFile(?:Sync)?\s*\(/.test(line)) {
      violations.push(`${relPath}:${lineNum} — Forbidden disk write (writeFile/writeFileSync)`);
    }

    // 4. Raw console.* outside Logger.ts
    if (!isLogger && /\bconsole\.(log|warn|error|debug|info)\s*\(/.test(line)) {
      violations.push(`${relPath}:${lineNum} — Forbidden raw console.* call outside src/logger/Logger.ts`);
    }
  });

  if (hasReaddirSync && hasDynamicRequire) {
    violations.push(`${relPath} — Forbidden readdirSync + dynamic require() pattern`);
  }
}

walk(SRC_DIR);

if (violations.length > 0) {
  process.stderr.write("Bytenode / Enterprise Guard FAILED:\n");
  for (const v of violations) {
    process.stderr.write(`  - ${v}\n`);
  }
  process.exit(1);
}

process.stdout.write("Bytenode / Enterprise Guard PASSED (0 violations).\n");
