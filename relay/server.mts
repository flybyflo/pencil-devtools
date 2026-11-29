import { execFile, spawn } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { homedir, hostname } from "node:os";
import path from "node:path";
import { parseArgs, promisify } from "node:util";
import { describeAnnotation } from "./prompt.ts";
import { AnnotationInput, type JobView } from "./schema.ts";
import { annotationStore, type Meta } from "./store.ts";
import { t3Thread } from "./t3.ts";
import { tailnet } from "./tailscale.ts";

const { values: args } = parseArgs({
  options: {
    app: { type: "string" },
    port: { type: "string", default: "4848" },
    thread: { type: "string" },
  },
});

const MAX_BODY_BYTES = 40 * 1024 * 1024;
const NEVER_STARTED_MS = 2 * 60 * 1000;

const port = Number(args.port);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  console.error(`pencil relay: --port must be a port number from 1 to 65535, got ${args.port}`);
  process.exit(1);
}
const tailscale = await tailnet(port).catch((err: unknown) => {
  console.error(`pencil relay: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
const origin = `${tailscale.ip}:${port}`;
const appUrl = reachable(args.app ?? "http://localhost:3000");
const root = process.cwd();
const projectKey = createHash("sha256").update(`${root}\n${appUrl}`).digest("hex").slice(0, 16);
const store = annotationStore(root);
const threadId = args.thread ?? process.env.PENCIL_T3_THREAD;
const t3 = threadId ? t3Thread(process.env.PENCIL_T3_BIN ?? path.join(homedir(), ".t3/bin/t3"), threadId) : null;
const relayId = await persistent("id", () => randomUUID());
const macName = await promisify(execFile)("scutil", ["--get", "ComputerName"]).then(
  ({ stdout }) => stdout.trim(),
  () => hostname().replace(".local", ""),
);
const admitted = new Set<string>();

const server = createServer((req, res) => {
  handle(req, res).catch((err: unknown) => {
    console.error(err);
    send(res, 500, { error: String(err) });
  });
});

server.listen(port, tailscale.ip, () => {
  console.log(`pencil relay for ${root}`);
  console.log(`  iPad app opens ${appUrl}`);
  console.log(`  annotations go to ${t3 ? `T3 thread ${threadId}` : "the MCP queue (no --thread given)"}`);
  console.log(`  listening on http://${origin}, for your own devices in this tailnet only`);
  advertise();
});

function advertise() {
  const bonjour = spawn("dns-sd", ["-R", macName, "_pencil-relay._tcp", "local", String(port), `url=http://${origin}`], { stdio: "ignore" });
  bonjour.on("error", () => console.log("  (Bonjour unavailable; iPads that already know this Mac still find it)"));
  const stop = () => {
    bonjour.kill();
    process.exit(0);
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
  process.on("exit", () => bonjour.kill());
}

type Admission = { ok: true; device: string } | { ok: false; reason: string };

async function admit(req: IncomingMessage): Promise<Admission> {
  if (req.headers["x-pencil"] !== "1") return { ok: false, reason: "missing X-Pencil: 1 header" };
  if (req.headers.host !== origin) return { ok: false, reason: `Host must be ${origin}` };
  const peer = req.socket.remoteAddress ? await tailscale.whois(req.socket.remoteAddress) : null;
  if (!peer) return { ok: false, reason: "not a device in this tailnet" };
  if (!peer.mine) return { ok: false, reason: `${peer.name} belongs to another Tailscale user` };
  return { ok: true, device: peer.name };
}

async function handle(req: IncomingMessage, res: ServerResponse) {
  const admission = await admit(req);
  if (!admission.ok) {
    console.log(`refused ${req.socket.remoteAddress ?? "unknown address"}: ${admission.reason}`);
    return send(res, 403, { error: admission.reason });
  }
  if (!admitted.has(admission.device)) {
    admitted.add(admission.device);
    console.log(`${admission.device} connected`);
  }
  const url = new URL(req.url ?? "/", "http://relay");
  const [, resource, id, extra] = url.pathname.split("/");

  if (req.method === "GET" && resource === "config") {
    return send(res, 200, { appUrl, project: path.basename(root), projectKey, id: relayId, mac: macName, macs: await tailscale.macs() });
  }

  if (req.method === "POST" && resource === "annotations" && !id) {
    const raw = await body(req);
    if (raw === null) {
      res.once("finish", () => req.socket.destroy());
      return send(res, 413, { error: `body over ${MAX_BODY_BYTES} bytes` });
    }
    const json = parseJson(raw);
    if (json === undefined) return send(res, 400, { error: "invalid JSON" });
    const parsed = AnnotationInput.safeParse(json);
    if (!parsed.success) return send(res, 400, { error: parsed.error.issues });
    if (parsed.data.projectKey !== projectKey) return send(res, 409, { error: "this relay now serves another project" });
    const { clientId, url: pageUrl, viewport, shots, references } = parsed.data;
    const added = await store.add(clientId, { url: pageUrl, viewport, createdAt: new Date().toISOString() }, shots, references);
    if (!added.isNew) return send(res, 200, { id: added.id, state: "waiting", text: "Sent." } satisfies JobView);
    const target = added.meta.target;
    console.log(`annotation ${added.id}${target ? ` on ${target.label}` : ""}, ${shots.length} screenshot(s), ${references.length} reference(s)`);
    void pump();
    return send(res, 200, { id: added.id, state: "waiting", text: "Sent." } satisfies JobView);
  }

  if (req.method === "GET" && resource === "annotations" && !id) return send(res, 200, await list());

  if (req.method === "GET" && resource === "annotations" && id && extra === "image") {
    if (!(await store.job(id))) return send(res, 404, { error: "unknown annotation" });
    res.writeHead(200, { "content-type": "image/png" });
    return res.end(await readFile(store.imagePath(id)));
  }

  if (req.method === "GET" && resource === "annotations" && id) {
    const job = await view(id);
    return job ? send(res, 200, job) : send(res, 404, { error: "unknown annotation" });
  }

  if (req.method === "DELETE" && resource === "annotations" && id) {
    const job = await store.job(id);
    if (!job) return send(res, 404, { error: "unknown annotation" });
    await store.hide(id);
    console.log(`annotation ${id} ${job.status === "queued" ? "cancelled" : "removed from history"}`);
    void pump();
    return send(res, 200, { cancelled: job.status === "queued" });
  }

  send(res, 404, { error: "not found" });
}

async function view(id: string): Promise<JobView | null> {
  const job = await store.job(id);
  if (!job) return null;
  switch (job.status) {
    case "done":
      return { id, state: "done", text: job.summary || "Done." };
    case "failed":
      return { id, state: "failed", text: job.summary };
    case "queued": {
      if (!t3) return { id, state: "waiting", text: "Waiting for an agent to pick it up." };
      const position = (await queued()).indexOf(id) + 1;
      return { id, state: "waiting", text: position <= 1 ? "Next up. Goes out when the agent is free." : `#${position} in the queue.` };
    }
    case "claimed": {
      if (!t3) return { id, state: "working", text: "The agent is on it." };
      const progress = await t3.progress(id, await store.run(id)).catch(() => ({ state: "working" as const, text: "The agent is on it." }));
      if (progress.state === "failed") {
        const settled = await store.job(id);
        if (settled?.status === "done") return { id, state: "done", text: settled.summary || "Done." };
      }
      if (progress.state === "waiting" && Date.now() - (await store.claimedAt(id)) > NEVER_STARTED_MS) {
        return { id, state: "failed", text: "The message never reached the agent. Send it again." };
      }
      return { id, ...progress };
    }
  }
}

type ListItem = JobView & { createdAt: string; url: string; label: string; references: number };

async function list(): Promise<ListItem[]> {
  const ids = (await store.ids()).reverse().slice(0, 60);
  const items = await Promise.all(
    ids.map(async (id) => {
      const job = await view(id);
      if (!job) return null;
      const meta = await store.meta(id).catch(() => null);
      if (!meta) return null;
      const label = meta.target?.label ?? (meta.references.length > 0 ? "Reference" : "Note");
      return { ...job, createdAt: meta.createdAt, url: meta.url, label, references: meta.references.length };
    }),
  );
  return items.filter((item) => item !== null);
}

async function queued() {
  const jobs = await Promise.all((await store.ids()).map((id) => store.job(id)));
  return jobs.filter((job) => job?.status === "queued").map((job) => job!.id);
}

let pumping = false;

async function pump() {
  if (!t3 || pumping) return;
  pumping = true;
  try {
    const jobs = (await Promise.all((await store.ids()).map((id) => store.job(id)))).filter((job) => job !== null);
    let busy = false;
    for (const job of jobs.filter((j) => j.status === "claimed")) {
      const current = await view(job.id);
      if (current?.state === "failed") await store.fail(job.id, current.text);
      else busy = true;
    }
    if (busy || !(await t3.idle())) return;
    const next = jobs.find((job) => job.status === "queued");
    if (next) await sendToT3(next.id, await store.meta(next.id));
  } catch (err) {
    console.error("queue:", err);
  } finally {
    pumping = false;
  }
}

if (t3) setInterval(() => void pump(), 2000);

async function sendToT3(id: string, meta: Meta) {
  if (!t3 || !(await store.claim(id))) return;
  const message = `${describeAnnotation(meta)}

Find the code in ${root} that renders what I marked and make the change. The dev server hot-reloads, so don't restart it. The iPad shows your latest chat message as live progress next to my note, so keep messages short while you work.

When done, write one short sentence summarizing the change to ${store.replyPath(id)}. The iPad shows it.`;
  void t3.send(message).then((runId) => (runId ? store.setRun(id, runId) : undefined)).catch((err: unknown) => {
    const detail = err instanceof Error && "stderr" in err ? String(err.stderr).trim() : String(err);
    return store.fail(id, `Could not reach T3 Code: ${detail}`);
  });
}

function reachable(raw: string) {
  const url = new URL(raw);
  if (url.hostname === "localhost" || url.hostname === "127.0.0.1") url.hostname = tailscale.ip;
  return url.toString();
}

async function persistent(name: string, create: () => string) {
  const file = path.join(homedir(), ".config/pencil-relay", name);
  const existing = await readFile(file, "utf8").catch(() => "");
  if (existing.trim()) return existing.trim();
  const fresh = create();
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, fresh, { mode: 0o600 });
  return fresh;
}

async function body(req: IncomingMessage): Promise<string | null> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > MAX_BODY_BYTES) return null;
    chunks.push(chunk as Buffer);
  }
  return Buffer.concat(chunks).toString("utf8");
}

function parseJson(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    return undefined;
  }
}

function send(res: ServerResponse, status: number, payload: unknown) {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(JSON.stringify(payload));
}
