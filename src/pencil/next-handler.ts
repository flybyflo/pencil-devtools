import { execFile } from "node:child_process";
import { homedir } from "node:os";
import path from "node:path";
import { AnnotationInput } from "./schema";
import { annotationStore, type Meta } from "./store";

const store = annotationStore(process.cwd());
const T3_THREAD = process.env.PENCIL_T3_THREAD;
const T3_BIN = process.env.PENCIL_T3_BIN ?? path.join(homedir(), ".t3/bin/t3");

export async function POST(request: Request) {
  if (process.env.NODE_ENV !== "development") return new Response("Not found", { status: 404 });
  const parsed = AnnotationInput.safeParse(await request.json());
  if (!parsed.success) return Response.json({ error: parsed.error.issues }, { status: 400 });
  const { url, viewport, imagePng } = parsed.data;
  const png = Buffer.from(imagePng.slice("data:image/png;base64,".length), "base64");
  const meta: Meta = { url, viewport, createdAt: new Date().toISOString() };
  const id = await store.add(meta, png);
  if (T3_THREAD) await sendToT3(T3_THREAD, id, meta);
  return Response.json(await store.job(id));
}

export async function GET(request: Request) {
  if (process.env.NODE_ENV !== "development") return new Response("Not found", { status: 404 });
  const job = await store.job(new URL(request.url).searchParams.get("id") ?? "");
  return job ? Response.json(job) : new Response("Unknown job", { status: 404 });
}

async function sendToT3(threadId: string, id: string, meta: Meta) {
  if (!(await store.claim(id))) return;
  const message = `Pencil annotation from the iPad for ${meta.url} (viewport ${meta.viewport.width}x${meta.viewport.height}).

Read the screenshot at ${store.imagePath(id)}. The red ink is my markup: circles, arrows, strike-throughs and handwritten instructions. Find the code in ${process.cwd()} that renders what I marked and make the change. The dev server hot-reloads, so don't restart it.

When done, write one short sentence summarizing the change to ${store.replyPath(id)}. The iPad shows it.`;
  execFile(T3_BIN, ["thread", "send", threadId, message], (err, _stdout, stderr) => {
    if (err) void store.finish(id, `Could not reach T3 Code: ${stderr.trim() || err.message}`);
  });
}
