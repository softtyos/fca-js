#!/usr/bin/env node
"use strict";

/**
 * Utility to extract Facebook Comet GraphQL { friendlyName, doc_id, sampleVariables }
 * from a saved Chrome/Antidetect HAR file so protocol/docIds.ts stays effortless to maintain.
 * Usage: node scripts/harvest-doc-ids.js path/to/facebook.har
 */
const fs = require("fs");
const path = require("path");

function harvestFromHar(harPath) {
  const raw = JSON.parse(fs.readFileSync(harPath, "utf8"));
  const entries = (raw.log && raw.log.entries) || [];
  const discovered = new Map();

  for (const entry of entries) {
    const req = entry.request || {};
    if (!String(req.url || "").includes("/api/graphql")) continue;
    const params = (req.postData && req.postData.params) || [];
    const map = {};
    for (const p of params) {
      map[p.name] = p.value;
    }
    const name = map.fb_api_req_friendly_name;
    const docId = map.doc_id;
    if (name && docId && !discovered.has(name)) {
      discovered.set(name, {
        friendlyName: name,
        docId,
        sampleVariables: map.variables ? map.variables.slice(0, 240) : "{}",
      });
    }
  }

  return Array.from(discovered.values());
}

if (require.main === module) {
  const target = process.argv[2];
  if (!target || !fs.existsSync(target)) {
    console.log("Usage: node scripts/harvest-doc-ids.js <path-to-facebook.har>");
    process.exit(0);
  }
  const list = harvestFromHar(path.resolve(target));
  console.table(list);
}

module.exports = { harvestFromHar };
