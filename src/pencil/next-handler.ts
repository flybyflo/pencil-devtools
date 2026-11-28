import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { AnnotationInput, type Target } from "./schema";

const DIR = path.join(process.cwd(), ".annotations");

export async function POST(request: Request) {
  if (process.env.NODE_ENV !== "development") return new Response("Not found", { status: 404 });
  const parsed = AnnotationInput.safeParse(await request.json());
  if (!parsed.success) return Response.json({ error: parsed.error.issues }, { status: 400 });
  const annotation = parsed.data;

  const createdAt = new Date();
  const id = createdAt.toISOString().replaceAll(":", "-").replace(".", "-");
  await mkdir(DIR, { recursive: true });
  const png = `${id}.png`;
  const { imagePng, ...rest } = annotation;
  await writeFile(path.join(DIR, png), Buffer.from(imagePng.slice("data:image/png;base64,".length), "base64"));
  await writeFile(path.join(DIR, `${id}.json`), JSON.stringify({ id, createdAt, image: png, ...rest }, null, 2));
  await writeFile(path.join(DIR, `${id}.md`), toMarkdown(id, annotation, png));
  return Response.json({ id, file: `.annotations/${id}.md` });
}

function toMarkdown(id: string, a: AnnotationInput, png: string): string {
  const targetLine = (t: Target, i: number) =>
    [
      `${i + 1}. \`<${t.tag}>\` ${t.components.length ? `in ${t.components.map((c) => `\`${c}\``).join(" ‹ ")}` : ""}`,
      `   - selector: \`${t.selector}\``,
      t.text && `   - text: "${t.text}"`,
      Object.keys(t.attributes).length > 0 &&
        `   - attrs: ${Object.entries(t.attributes)
          .map(([k, v]) => `${k}="${v}"`)
          .join(" ")}`,
      `   - marked by stroke ${t.strokeIndex + 1} (${a.strokes[t.strokeIndex]?.kind})`,
    ]
      .filter(Boolean)
      .join("\n");
  return `# UI annotation ${id}

- page: ${a.url} (${a.title})
- viewport: ${a.viewport.width}×${a.viewport.height} @${a.viewport.devicePixelRatio}x, scrolled to ${Math.round(a.viewport.scrollX)},${Math.round(a.viewport.scrollY)}
- strokes: ${a.strokes.map((s, i) => `${i + 1}:${s.kind}`).join(", ")}
- drawing: ./${png} (red = pen strokes incl. handwriting, blue boxes = detected elements)

## Note

${a.note || "_(no typed note; read the handwriting in the drawing)_"}

## Elements

${a.targets.map(targetLine).join("\n") || "_none detected_"}
`;
}
