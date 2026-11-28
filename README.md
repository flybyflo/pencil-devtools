# pencil-devtools

A dev-only overlay for marking up a running Next.js app with Apple Pencil on an iPad. A coding agent then reads the result from `.annotations/`.

## Try it

```sh
pnpm install
pnpm dev:ipad          # binds to this Mac's Wi-Fi IP, e.g. http://192.168.1.20:3000
```

Open that URL in Safari on the iPad (same Wi-Fi). Tap **✎ Annotate**.

- The Pencil draws. Fingers still scroll and tap the app.
- Circle elements, draw arrows pointing at things, or handwrite on the page.
- Type or Scribble a note in the panel, then tap **Send**.
- On a Mac, the mouse draws while annotating is on.

Then tell your agent: "apply the annotations in .annotations/".

## Layout

- `src/pencil/core.ts` is the framework-independent overlay: `mountPencil({ endpoint })` returns an unmount function.
- `src/pencil/inspect.ts` classifies strokes and finds the elements they mark, plus React component names from fibers.
- `src/pencil/schema.ts` defines the payload (zod).
- `src/pencil/next-handler.ts` is the dev-only POST handler that writes `.annotations/<id>.{md,json,png}`.
- `src/pencil/PencilDevTools.tsx` is the React mount, rendered in `src/app/layout.tsx` only in development.
