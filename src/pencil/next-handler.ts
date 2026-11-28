import { spawn } from "node:child_process";
import { createWriteStream } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { AnnotationInput, type Job } from "./schema";

const ROOT = process.cwd();
const DIR = path.join(ROOT, ".annotations");

type Queue = { jobs: Map<string, Job>; tail: Promise<void> };
const globalQueue = globalThis as typeof globalThis & { __pencilQueue?: Queue };
const queue = (globalQueue.__pencilQueue ??= { jobs: new Map(), tail: Promise.resolve() });

export async function POST(request: Request) {
  if (process.env.NODE_ENV !== "development") return new Response("Not found", { status: 404 });
  const parsed = AnnotationInput.safeParse(await request.json());
  if (!parsed.success) return Response.json({ error: parsed.error.issues }, { status: 400 });
  const { url, viewport, imagePng } = parsed.data;

  const id = new Date().toISOString().replaceAll(":", "-").replace(".", "-");
  await mkdir(DIR, { recursive: true });
  const image = path.join(DIR, `${id}.png`);
  await writeFile(image, Buffer.from(imagePng.slice("data:image/png;base64,".length), "base64"));

  const job: Job = { id, status: "queued", summary: "" };
  queue.jobs.set(id, job);
  queue.tail = queue.tail.then(() => runCodex(job, image, url, viewport));
  return Response.json(job);
}

export async function GET(request: Request) {
  if (process.env.NODE_ENV !== "development") return new Response("Not found", { status: 404 });
  const id = new URL(request.url).searchParams.get("id") ?? "";
  const job = queue.jobs.get(id);
  return job ? Response.json(job) : new Response("Unknown job", { status: 404 });
}

function prompt(url: string, viewport: { width: number; height: number }) {
  return `The attached image is a screenshot of this app running at ${url} (viewport ${viewport.width}x${viewport.height}).
I drew on it with Apple Pencil in red: circles, arrows, strike-throughs, and handwritten instructions.
Read my handwriting and markings, find the code in this repository that renders what I marked, and make the change I asked for.
Do not ask questions; make your best interpretation. The dev server hot-reloads, so do not start it.
Finish with one short sentence describing what you changed.`;
}

async function runCodex(job: Job, image: string, url: string, viewport: { width: number; height: number }) {
  job.status = "running";
  const replyFile = path.join(DIR, `${job.id}.reply.txt`);
  const log = createWriteStream(path.join(DIR, `${job.id}.log`));
  const code = await new Promise<number | null>((resolve) => {
    const child = spawn(
      "codex",
      ["exec", "--sandbox", "workspace-write", "--cd", ROOT, "--image", image, "--output-last-message", replyFile, prompt(url, viewport)],
      { cwd: ROOT, stdio: ["ignore", "pipe", "pipe"] },
    );
    child.stdout.pipe(log);
    child.stderr.pipe(log);
    child.on("error", (err) => {
      log.write(`\n${err.message}\n`);
      resolve(null);
    });
    child.on("close", resolve);
  });
  log.end();
  const reply = await readFile(replyFile, "utf8").catch(() => "");
  job.status = code === 0 ? "done" : "failed";
  job.summary = reply.trim().slice(0, 300) || (code === 0 ? "Codex finished." : `Codex exited with ${code}. See .annotations/${job.id}.log`);
}
