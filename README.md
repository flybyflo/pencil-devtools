# pencil-devtools

A dev-only overlay for marking up a running Next.js app with Apple Pencil on an iPad. A coding agent then reads the result from `.annotations/`.

## Try it

```sh
pnpm install
pnpm dev:ipad          # binds to this Mac's Wi-Fi IP, e.g. http://192.168.1.20:3000
```

Open that URL in Safari on the iPad (same Wi-Fi). Tap **✎ Annotate**.

- The Pencil draws. Fingers still scroll and tap the app. On a Mac the mouse draws.
- Write what you want right on the page: circle things, cross things out, scribble instructions.
- Tap **Send**. The page is screenshotted with your ink on top and handed to `codex exec` in this repo. The status pill shows when Codex is working and its one-line summary when it's done. Next.js hot-reloads the result.

Jobs run one at a time. The screenshot, the Codex log and its reply land in `.annotations/`.

## Layout

- `src/pencil/core.ts` is the framework-independent overlay: `mountPencil({ endpoint })` returns an unmount function.
- `src/pencil/next-handler.ts` is the dev-only route: POST saves the PNG and queues a Codex run, GET reports job status.
- `src/pencil/PencilDevTools.tsx` is the React mount, rendered in `src/app/layout.tsx` only in development.
