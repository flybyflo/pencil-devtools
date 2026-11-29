# pencil-devtools

Mark up any web app you're developing with Apple Pencil on an iPad, and have a coding agent make the change. Nothing goes into your project: the iPad app brings the overlay, and a small relay on the Mac hands your notes to the agent.

## Pieces

- **iPad app** (`ios/`). A fullscreen browser with no buttons. It injects the overlay into whatever page it shows, takes the screenshot, and has a reference browser built in.
- **Relay** (`relay/`). A small Node server you start in the project you're working on. It saves annotations to `<project>/.annotations/`, posts them to a T3 Code thread, reports progress back to the iPad, and tells the app which dev URL to open.
- **This Next app** (`src/`). Only a demo page to scribble on. It has no pencil code.

## Use it with any project

1. Turn on Tailscale on the iPad and on each Mac, signed in as the same user. The relay trusts only devices of its Mac's own Tailscale user, so there is nothing to pair. If `tailscale` isn't on your PATH, the CLI is at `/Applications/Tailscale.app/Contents/MacOS/Tailscale`.
2. Run your dev server on the Mac's tailnet address so the iPad can reach it, for example `next dev -H $(tailscale ip -4)`. In this repo, `pnpm dev:ipad` does that.
3. Start the relay in that project's folder:

   ```sh
   ~/Developer/pencil-devtools/relay/pencil-relay --thread <T3 thread id> --app http://localhost:3000
   ```

   `--app` defaults to `http://localhost:3000`, rewritten to this Mac's tailnet IP for the iPad. Inside a T3 thread, `echo $T3CODE_THREAD_ID` prints the thread id. Without `--thread`, annotations wait for an MCP client instead (see below).
4. Open the Pencil app on the iPad. It connects to the Mac you picked last, or else to the first one it finds, without a prompt.

   The first time, put the iPad on the same Wi-Fi as one Mac running the relay, and allow Local Network access when the iPad asks. The app learns that Mac's tailnet address from Bonjour. Each relay also lists your other online Macs. After that, the iPad finds your Macs from any network.

   When you restart the relay in another project on the same Mac, the iPad switches to it and reloads. A note sent from the old page in that moment fails rather than reaching the other project. Draw it again once the new page shows. Pull down to reload by hand.

Install or update the app with the iPad plugged in or paired in Xcode:

```sh
pnpm ios:install       # needs Xcode and xcodegen; picks the first paired iPad, or set PENCIL_DEVICE
```

It signs with the Team ID from your Apple Development certificate (or set `PENCIL_TEAM`). Nothing machine-specific is built into the app. Each Mac's relay keeps its id in `~/.config/pencil-relay/`.

The iPad reaches the relay over Tailscale, so the two can be on different networks, including guest or office Wi-Fi with client isolation. The relay listens only on the Mac's Tailscale IPv4 address and answers a request only if all of these hold:

- It carries an `X-Pencil: 1` header. A web page can't send that header to another origin without a CORS preflight, and the relay never grants one.
- Its `Host` is the relay's own `<tailnet ip>:<port>`. That stops DNS rebinding.
- `tailscale whois` says the sender belongs to the Mac's own Tailscale user. That keeps out other users' devices and nodes shared into your tailnet.

Any other request gets a 403, and the relay log says why.

So the relay takes notes from every device signed in as the Mac's Tailscale user, including your other laptops and phones. The app also sends notes to any relay it finds at a Tailscale address. Use a tailnet that only you sign in to.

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
- `relay/server.mts` is the relay. `relay/store.ts` keeps the `.annotations/` queue it shares with the MCP server. `relay/t3.ts` talks to the T3 thread, `relay/tailscale.ts` runs the Tailscale CLI, and `relay/prompt.ts` writes the message the agent gets.
- `mcp/server.mts` is the stdio MCP server.
