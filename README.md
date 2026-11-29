# pencil-devtools

Mark up any web app you're developing with Apple Pencil on an iPad, and have a coding agent make the change. Nothing goes into your project: the iPad app brings the overlay, and a small relay on the Mac hands your notes to the agent.

## Pieces

- **iPad app** (`ios/`). A fullscreen browser with no buttons. It injects the overlay into whatever page it shows, takes the screenshot, and has a reference browser built in.
- **Relay** (`relay/`). A small Node server you start in the project you're working on. It saves annotations to `<project>/.annotations/`, posts them to a T3 Code thread, reports progress back to the iPad, and tells the app which dev URL to open.
- **This Next app** (`src/`). Only a demo page to scribble on. It has no pencil code.

## Use it with any project

1. Run your dev server so the iPad can reach it, for example `next dev -H $(ipconfig getifaddr en0)`.
2. Start the relay in that project's folder:

   ```sh
   ~/Developer/pencil-devtools/relay/pencil-relay --thread <T3 thread id> --app http://localhost:3000
   ```

   `--app` defaults to `http://localhost:3000`, rewritten to this Mac's Wi-Fi IP for the iPad. Inside a T3 thread, `echo $T3CODE_THREAD_ID` prints the thread id. Without `--thread`, annotations wait for an MCP client instead (see below).
3. Open the Pencil app on the iPad. It finds every Mac running the relay on the same Wi-Fi (Bonjour). The first time, it offers to pair: tap Pair, then Allow in the dialog on the Mac. The iPad keeps each Mac's token in its keychain and reconnects to the last one it used, so the same app works with several Macs and on any network. Pull down to reload after switching projects.

Install or update the app with the iPad plugged in or paired in Xcode:

```sh
pnpm ios:install       # needs Xcode and xcodegen; picks the first paired iPad, or set PENCIL_DEVICE
```

It signs with the Team ID from your Apple Development certificate (or set `PENCIL_TEAM`). Nothing machine-specific is built into the app. Each Mac's relay keeps its own token and id in `~/.config/pencil-relay/`.

Pairing needs the iPad and the Mac on the same network without client isolation. Guest and corporate Wi-Fi often block devices from reaching each other; a personal hotspot works in that case.

## On the iPad

- **Draw** with the Pencil. Fingers scroll and tap as usual.
- **Squeeze** the Pencil to send. The section under your ink gets an outline and your ink stays on it, faded, while the agent works. A label beside it shows the agent's latest message, then its summary in green when it's done. You can keep drawing and sending in the meantime.
- **Double-tap** the Pencil to undo the last stroke or reference.
- **Swipe in from the right edge** to open the reference browser. Drag a rectangle over any site with the Pencil and the snip pops out; drag it onto your page. It stays there as a floating sticker labelled REF 1 until you send: move it with a finger, pinch to resize, drag it off the screen edge to remove it, and draw arrows and notes over it with the Pencil. An arrow that starts on a sticker tells the agent which part of your page it's for. The agent gets each snip as its own image plus the computed styles of what you cut out.
- **Library and Settings** sit next to the reference browser's address bar. The Library menu holds your favourite UI sites and adds or removes the current one. Settings edits the Library, switches to desktop websites, and lets you sign in to sites like X once; sign-ins persist.
- **Swipe in from the left edge** to open Requests: what's queued or in progress, with live status, and past requests with their screenshot and the agent's summary. Swipe a row to cancel a queued request or remove one from the history; tap it for the full screenshot.
- **Pull down** to reload.

The relay keeps its own queue and sends the next note to the thread only when the agent is free, so a queued note can still be cancelled. A note the agent never starts within two minutes of sending shows as failed.

## Or hook up an agent over MCP

Without `--thread`, annotations wait in `.annotations/` for an MCP client. The `pencil` MCP server hands them to whichever agent is listening.

```sh
# Claude Code (user scope, works from any folder)
claude mcp add --scope user pencil -- node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON "$PWD/mcp/server.mts" /abs/path/to/project
```

Then tell the agent "listen for pencil annotations". It calls `wait_for_annotation`, gets the screenshot and any references, edits the code, calls `finish_annotation` (the summary shows on the iPad), and waits again.

## Layout

- `overlay/overlay.ts` is the in-page overlay. `ios/install.sh` bundles it into the app with esbuild.
- `ios/PencilBrowser/` is the app: `BrowserViewController` (page, Pencil gestures, bridge to the overlay), `ReferencePane` (reference browser and snipping), `RelayClient`.
- `relay/server.mts` is the relay, `relay/store.ts` the `.annotations/` queue it shares with the MCP server, `relay/t3.ts` the T3 thread client, `relay/prompt.ts` the message the agent gets.
- `mcp/server.mts` is the stdio MCP server.
