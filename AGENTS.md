<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## UI annotations from the iPad

Nothing pencil-related lives in `src/`; it's a demo page. The overlay is `overlay/overlay.ts`, injected by the iPad app in `ios/`. The relay (`relay/server.mts`) receives annotations from the app, stores them in `.annotations/`, and posts each one to a T3 Code thread, or leaves it for the `pencil` MCP server (`mcp/server.mts`) when no thread is given.
