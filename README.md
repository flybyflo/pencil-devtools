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
- Tap **Send**. The page is screenshotted with your ink on top and queued in `.annotations/`.

## Or use the iPad app

`ios/` is a fullscreen browser with no buttons. The Pencil always draws.

- **Squeeze** the Pencil (Pencil Pro) to send.
- **Double-tap** the Pencil to undo the last stroke.
- **Pull down** to reload, for example after restarting the dev server.

Install it with the iPad plugged in or paired over Wi-Fi in Xcode:

```sh
pnpm ios:install       # needs Xcode and xcodegen; picks the first paired iPad, or set PENCIL_DEVICE
```

The script bakes this Mac's current Wi-Fi IP into the app, so run it again if the IP changes.

## Send straight into a T3 Code thread

Put the thread id in `.env.local`:

```sh
PENCIL_T3_THREAD=<thread id>   # inside a T3 thread: echo $T3CODE_THREAD_ID
```

Each Send then posts a message to that thread through `~/.t3/bin/t3 thread send` (override with `PENCIL_T3_BIN`). The message points the agent at the screenshot and asks it to write a one-line summary to `.annotations/<id>.reply.txt`, which the iPad shows. A busy thread gets it as its next turn.

## Or hook up an agent over MCP

Without `PENCIL_T3_THREAD`, annotations wait in the queue for an MCP client.

The `pencil` MCP server hands annotations to whichever agent is listening.

```sh
# Claude Code (user scope, works from any folder)
claude mcp add --scope user pencil -- node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON "$PWD/mcp/server.mts" "$PWD"

# Codex: ~/.codex/config.toml
# [mcp_servers.pencil]
# command = "node"
# args = ["/abs/path/pencil-devtools/mcp/server.mts", "/abs/path/pencil-devtools"]
# tool_timeout_sec = 600
```

Then tell the agent "listen for pencil annotations". It calls `wait_for_annotation`, gets the screenshot, edits the code, calls `finish_annotation` (the summary shows on the iPad), and waits again.

## Layout

- `src/pencil/core.ts` is the framework-independent overlay: `mountPencil({ endpoint })` returns an unmount function.
- `src/pencil/store.ts` is the `.annotations/` queue shared by the route and the MCP server. Claiming is atomic, so two agents never take the same annotation.
- `src/pencil/next-handler.ts` is the dev-only route: POST saves the PNG, GET reports status to the iPad.
- `mcp/server.mts` is the stdio MCP server.
- `src/pencil/PencilDevTools.tsx` is the React mount, rendered in `src/app/layout.tsx` only in development.
