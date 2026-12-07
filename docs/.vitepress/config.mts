import { defineConfig } from "vitepress";

export default defineConfig({
  title: "@softtynet/fca-js",
  description: "Enterprise-grade Facebook Messenger Protocol SDK (TypeScript, CommonJS, Multi-Account Isolated)",
  base: "/fca-js/",
  themeConfig: {
    nav: [
      { text: "Guide", link: "/guide/getting-started" },
      { text: "API Reference", link: "/api/client" },
      { text: "npm", link: "https://www.npmjs.com/package/@softtynet/fca-js" },
    ],
    sidebar: [
      {
        text: "Guide",
        items: [
          { text: "Getting Started", link: "/guide/getting-started" },
          { text: "Multi-Account & Isolation", link: "/guide/multi-account" },
          { text: "Errors & Security", link: "/guide/errors" },
        ],
      },
      {
        text: "API Reference",
        items: [
          { text: "FcaClient & Methods", link: "/api/client" },
        ],
      },
    ],
    socialLinks: [
      { icon: "github", link: "https://github.com/softtyos/fca-js" },
    ],
    search: {
      provider: "local",
    },
    footer: {
      message: "Released under the MIT License.",
      copyright: "Copyright © SofttyOS",
    },
  },
});
