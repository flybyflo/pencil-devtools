import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { isIPv4 } from "node:net";
import { promisify } from "node:util";
import { z } from "zod";

const run = promisify(execFile);

const APP_CLI = "/Applications/Tailscale.app/Contents/MacOS/Tailscale";
const bin = existsSync(APP_CLI) ? APP_CLI : "tailscale";

const Device = z.object({
  UserID: z.string(),
  OS: z.string(),
  Online: z.boolean(),
  TailscaleIPs: z.array(z.string()).nullish(),
});

const Status = z.object({
  BackendState: z.string(),
  Self: Device.extend({ Tags: z.array(z.string()).nullish() }).nullish(),
  Peer: z.record(z.string(), z.unknown()).nullish(),
});

const WhoIs = z.object({
  Node: z.object({ ComputedName: z.string() }),
  UserProfile: z.object({ ID: z.string() }),
});

type Peer = { name: string; mine: boolean };

const CLI_TIMEOUT_MS = 5_000;
const WHOIS_MS = 60_000;
const MACS_MS = 30_000;

function int64IdsAsText(key: string, value: unknown, context?: { source?: string }) {
  return (key === "ID" || key === "UserID") && typeof value === "number" ? (context?.source ?? value) : value;
}

async function cli(...args: string[]): Promise<unknown> {
  const { stdout } = await run(bin, args, { timeout: CLI_TIMEOUT_MS });
  return JSON.parse(stdout, int64IdsAsText);
}

async function status() {
  return Status.parse(await cli("status", "--json"));
}

const ipv4 = (device: z.infer<typeof Device>) => device.TailscaleIPs?.find((ip) => isIPv4(ip));

export async function tailnet(port: number) {
  const current = await status().catch(() => {
    throw new Error(`can't read Tailscale's status with ${bin}. Install Tailscale, open it, and sign in.`);
  });
  if (current.BackendState !== "Running" || !current.Self) {
    throw new Error(`Tailscale isn't running on this Mac (${current.BackendState}). Turn it on and start the relay again.`);
  }
  if (current.Self.Tags?.length) {
    throw new Error("the relay needs a Mac signed in to Tailscale as a person, not a tagged device.");
  }
  const ip = ipv4(current.Self);
  if (!ip) throw new Error("Tailscale gave this Mac no IPv4 address, and the relay listens only on one.");
  const userId = current.Self.UserID;

  const whoisCache = new Map<string, { at: number; peer: Promise<Peer | null> }>();
  let macsCache: { at: number; macs: Promise<string[]> } | null = null;

  return {
    ip,

    whois(address: string): Promise<Peer | null> {
      const hit = whoisCache.get(address);
      if (hit && Date.now() - hit.at < WHOIS_MS) return hit.peer;
      const peer = cli("whois", "--json", address)
        .then((raw) => {
          const { Node, UserProfile } = WhoIs.parse(raw);
          return { name: Node.ComputedName, mine: UserProfile.ID === userId };
        })
        .catch(() => {
          whoisCache.delete(address);
          return null;
        });
      whoisCache.set(address, { at: Date.now(), peer });
      return peer;
    },

    macs(): Promise<string[]> {
      if (!macsCache || Date.now() - macsCache.at > MACS_MS) {
        const macs = status()
          .then(({ Peer }) =>
            Object.values(Peer ?? {})
              .flatMap((raw) => {
                const peer = Device.safeParse(raw);
                return peer.success ? [peer.data] : [];
              })
              .filter((peer) => peer.OS === "macOS" && peer.Online && peer.UserID === userId)
              .flatMap((peer) => ipv4(peer) ?? [])
              .map((address) => `http://${address}:${port}`),
          )
          .catch(() => []);
        macsCache = { at: Date.now(), macs };
      }
      return macsCache.macs;
    },
  };
}
