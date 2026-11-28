<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## UI annotations from the iPad

`src/pencil/` is a dev-only overlay. On Send it posts a screenshot of the page with Apple Pencil ink on top, and `next-handler.ts` runs `codex exec` on it in this repo, one job at a time. Each job leaves `.annotations/<id>.png`, `<id>.log`, and `<id>.reply.txt`.
