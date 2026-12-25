/** Keeps the modular monolith modular. Run with `pnpm boundaries`. */
export default {
  forbidden: [
    {
      name: "no-cycles",
      comment: "Files must not import each other in a circle.",
      severity: "error",
      from: {},
      to: { circular: true },
    },
    {
      name: "platform-knows-no-module",
      comment: "The platform is shared by every module, so it can't depend on one.",
      severity: "error",
      from: { path: "^apps/bot/src/platform/" },
      to: { path: "^apps/bot/src/modules/" },
    },
    {
      name: "modules-use-the-front-door",
      comment: "Other modules may only be imported through their index.ts.",
      severity: "error",
      from: { path: "^apps/bot/src/modules/([^/]+)/" },
      to: {
        path: "^apps/bot/src/modules/([^/]+)/",
        pathNot: ["^apps/bot/src/modules/$1/", "^apps/bot/src/modules/[^/]+/index\\.ts$"],
      },
    },
    {
      name: "core-and-sentinel-call-nobody",
      comment: "Core and Sentinel must not depend on another module.",
      severity: "error",
      from: { path: "^apps/bot/src/modules/(core|sentinel)/" },
      to: { path: "^apps/bot/src/modules/", pathNot: "^apps/bot/src/modules/$1/" },
    },
    {
      name: "only-core-can-be-called",
      comment: "Pulse and Nexus may call Core. Everything else travels as an event.",
      severity: "error",
      from: { path: "^apps/bot/src/modules/([^/]+)/" },
      to: {
        path: "^apps/bot/src/modules/(pulse|nexus|sentinel)/",
        pathNot: "^apps/bot/src/modules/$1/",
      },
    },
    {
      name: "rules-stay-free-of-discord",
      comment: "Domain and service code must work without Discord or HTTP.",
      severity: "error",
      from: { path: "^apps/bot/src/modules/[^/]+/(domain|services)/" },
      to: { path: "node_modules/(discord\\.js|hono)" },
    },
  ],
  options: {
    doNotFollow: { path: "node_modules" },
    exclude: { path: "/generated/" },
    tsPreCompilationDeps: true,
    tsConfig: { fileName: "apps/bot/tsconfig.json" },
  },
};
