import { AnnotationInput } from "./schema";
import { annotationStore } from "./store";

const store = annotationStore(process.cwd());

export async function POST(request: Request) {
  if (process.env.NODE_ENV !== "development") return new Response("Not found", { status: 404 });
  const parsed = AnnotationInput.safeParse(await request.json());
  if (!parsed.success) return Response.json({ error: parsed.error.issues }, { status: 400 });
  const { url, viewport, imagePng } = parsed.data;
  const png = Buffer.from(imagePng.slice("data:image/png;base64,".length), "base64");
  const id = await store.add({ url, viewport, createdAt: new Date().toISOString() }, png);
  return Response.json(await store.job(id));
}

export async function GET(request: Request) {
  if (process.env.NODE_ENV !== "development") return new Response("Not found", { status: 404 });
  const job = await store.job(new URL(request.url).searchParams.get("id") ?? "");
  return job ? Response.json(job) : new Response("Unknown job", { status: 404 });
}
