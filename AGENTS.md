<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## UI annotations from the iPad

`.annotations/` holds feedback drawn on the running app with Apple Pencil. Each annotation is three files with the same timestamp:

- `<id>.md` lists the page, the typed note, and the detected elements with their React component chain, selector, and text. Read this first.
- `<id>.png` is the drawing. Red is pen strokes, including handwritten notes. Blue boxes are the detected elements. Read the handwriting from it when the note is empty.
- `<id>.json` is the same data, machine readable.

When asked to "apply the annotations", handle each `.md` oldest first, locate the components by name with grep, make the change, then delete that annotation's three files.
