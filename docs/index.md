---
layout: home

hero:
  name: "@softtynet/fca-js"
  text: "Enterprise Facebook Messenger SDK"
  tagline: TypeScript · Pure CommonJS · Multi-Account Isolated · Zero-Port · Bytenode-Compatible
  actions:
    - theme: brand
      text: Get Started
      link: /guide/getting-started
    - theme: alt
      text: API Reference
      link: /api/client
    - theme: alt
      text: GitHub
      link: https://github.com/softtyos/fca-js

features:
  - title: Strict Per-Instance Isolation
    details: Run 100+ Facebook accounts in one Node.js process with independent CookieVault, HttpClient, ProxyAgent, BrowserProfile, and MQTT connections.
  - title: Bytenode & Electron Ready
    details: 100% static top-level imports compiled to CommonJS with zero disk I/O and zero listening ports.
  - title: Non-Blocking Realtime MQTT
    details: Powered by mqtt v5 + ws + HttpsProxyAgent. Emits incoming messages in <5ms with built-in LRU deduplication.
  - title: Fail-Fast Checkpoint Protection
    details: Automatically classifies checkpoints (1357004), expired sessions (1357001/190), and blocks (368) to halt automation immediately.
---
