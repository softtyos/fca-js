#!/usr/bin/env node
"use strict";

const fs = require("fs");
const path = require("path");
const { FcaClient, ConsoleLogger } = require("../dist/index.js");

function loadDotEnv(filePath) {
  if (!fs.existsSync(filePath)) return;
  const content = fs.readFileSync(filePath, "utf8");
  for (const line of content.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eqIdx = trimmed.indexOf("=");
    if (eqIdx === -1) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    let val = trimmed.slice(eqIdx + 1).trim();
    if ((val.startsWith("'") && val.endsWith("'")) || (val.startsWith('"') && val.endsWith('"'))) {
      val = val.slice(1, -1);
    }
    if (!process.env[key]) {
      process.env[key] = val;
    }
  }
}

async function main() {
  loadDotEnv(path.resolve(__dirname, "..", ".env"));
  const appState = process.env.FCA_APPSTATE_JSON;
  if (!appState || appState.trim() === "[]") {
    console.error("Missing FCA_APPSTATE_JSON in .env");
    process.exit(1);
  }

  const client = new FcaClient({
    proxy: process.env.FCA_PROXY || undefined,
    userAgent:
      process.env.FCA_USER_AGENT ||
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    selfListen: false,
    autoMarkRead: false,
    autoMarkDelivery: false,
    autoReconnect: true,
    logger: new ConsoleLogger("info"),
  });

  client.on("connection:state", (state) => {
    console.log(`[STATE] ${state}`);
  });

  client.on("auth:invalid", (err) => {
    console.error(`[AUTH_INVALID] ${err.code}: ${err.message}`);
  });

  const handleIncoming = async (msg) => {
    console.log("\n=== REAL INCOMING MESSAGE RECEIVED ===");
    console.log(JSON.stringify(msg, null, 2));
    console.log("======================================\n");
    await client.destroy();
    process.exit(0);
  };

  client.on("message", handleIncoming);
  client.on("message_reply", handleIncoming);

  const snap = await client.loginWithAppState(appState);
  console.log(`Logged in as ${snap.userId} (region: ${snap.region})`);

  await client.startListening();
  console.log(`READY! Listening on MQTT (irisSeqId=${client.context.irisSeqId}).`);
  console.log("Waiting up to 120s for a real incoming message from another user...");

  setTimeout(async () => {
    console.error("TIMEOUT: No incoming message received within 120s.");
    await client.destroy();
    process.exit(1);
  }, 120_000);
}

main().catch((err) => {
  console.error("LIVE LISTEN ERROR:", err);
  process.exit(1);
});
