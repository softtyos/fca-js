import { defineConfig } from "vitepress";

export default defineConfig({
  title: "@softtynet/fca-js",
  description:
    "Enterprise-grade Facebook Messenger Protocol SDK (TypeScript, CommonJS, Multi-Account Isolated, Zero-Port, Bytenode-Compatible)",
  base: "/fca-js/",
  lastUpdated: true,
  themeConfig: {
    outline: [2, 3],
    nav: [
      { text: "Guide", link: "/guide/getting-started" },
      { text: "API Reference", link: "/api/client" },
      { text: "v4.0.0", link: "https://www.npmjs.com/package/@softtynet/fca-js" },
    ],
    sidebar: [
      {
        text: "Introduction",
        items: [
          { text: "Getting Started", link: "/guide/getting-started" },
          { text: "4-Layer Architecture", link: "/guide/architecture" },
        ],
      },
      {
        text: "Production Guides",
        items: [
          { text: "Multi-Account & Isolation", link: "/guide/multi-account" },
          { text: "Realtime MQTT & Events", link: "/guide/realtime-mqtt" },
          { text: "Errors, Checkpoints & Logging", link: "/guide/errors" },
          { text: "Protocol Registry & Overrides", link: "/guide/protocol-overrides" },
        ],
      },
      {
        text: "API Reference",
        items: [
          { text: "FcaClient & Lifecycle", link: "/api/client" },
          { text: "Messaging APIs", link: "/api/messaging" },
          { text: "Threads, Users & Social", link: "/api/threads-users-social" },
          { text: "All Methods (Auto-Generated)", link: "/api/generated-methods" },
        ],
      },
    ],
    socialLinks: [
      { icon: "github", link: "https://github.com/softtyos/fca-js" },
    ],
    search: {
      provider: "local",
    },
    editLink: {
      pattern: "https://github.com/softtyos/fca-js/edit/main/docs/:path",
      text: "Edit this page on GitHub",
    },
    footer: {
      message: "Released under the MIT License.",
      copyright: "Copyright © SofttyOS",
    },
  },
});
