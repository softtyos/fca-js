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

  const rawAppState = process.env.FCA_APPSTATE_JSON;
  if (!rawAppState || rawAppState.trim() === "[]") {
    console.error("ERROR: Please paste your appState JSON into .env (FCA_APPSTATE_JSON=...) first.");
    process.exit(1);
  }

  const client = new FcaClient({
    proxy: process.env.FCA_PROXY || undefined,
    userAgent: process.env.FCA_USER_AGENT || undefined,
    autoMarkRead: false,
    autoMarkDelivery: false,
    autoReconnect: false,
    logger: new ConsoleLogger("info"),
  });

  client.on("auth:invalid", (err) => {
    console.error("[EVENT auth:invalid]", err.code, err.message);
  });

  client.on("connection:state", (state) => {
    console.log("[EVENT connection:state]", state);
  });

  client.on("message", (msg) => {
    console.log("[EVENT message]", { threadID: msg.threadID, senderID: msg.senderID, body: msg.body });
  });

  try {
    console.log("1) Testing loginWithAppState()...");
    const snapshot = await client.loginWithAppState(rawAppState);
    console.log("   OK! userId:", snapshot.userId, "| region:", snapshot.region, "| mqttEndpoint:", Boolean(snapshot.mqttEndpoint));

    console.log("2) Testing getUserInfo()...");
    const users = await client.getUserInfo(snapshot.userId);
    const me = users[snapshot.userId];
    console.log("   OK! Profile name:", me ? me.name : "(not returned)");

    console.log("3) Testing getThreadList(5)...");
    const threads = await client.getThreadList(5);
    console.log("   OK! Threads fetched:", threads.length);
    for (const t of threads.slice(0, 3)) {
      console.log(`   - [${t.threadID}] ${t.name || "(DM)"} | unread: ${t.unreadCount}`);
    }

    console.log("4) Testing MQTT startListening() for 5 seconds...");
    await client.startListening();
    console.log("   OK! MQTT connected! Waiting 5s for any live events...");
    await new Promise((r) => setTimeout(r, 5000));

    const testThreadId = process.env.FCA_TEST_THREAD_ID || snapshot.userId;
    console.log(`5) Testing sendMessage("hi") to thread ${testThreadId}...`);
    const res = await client.sendMessage("hi", testThreadId);
    console.log("   OK! Sent messageID:", res.messageID);

    console.log("6) Testing destroy()...");
    await client.destroy();
    console.log("   OK! Active timers:", client.timerRegistry.activeCount, "| state:", client.connectionState);
    console.log("\nALL LIVE SMOKE TESTS PASSED!");
  } catch (err) {
    console.error("\nLIVE SMOKE TEST FAILED:", err);
    await client.destroy();
    process.exit(1);
  }
}

main();
