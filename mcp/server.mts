import { readFile } from "node:fs/promises";
import path from "node:path";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { describeAnnotation } from "../relay/prompt.ts";
import { annotationStore } from "../relay/store.ts";

const root = path.resolve(process.argv[2] ?? process.cwd());
const store = annotationStore(root);

const server = new McpServer({ name: "pencil", version: "0.1.0" });

server.registerTool(
  "wait_for_annotation",
  {
    description: `Wait for the next Apple Pencil annotation sent from the iPad for the app in ${root}.
Returns a screenshot of the page with the user's red ink on top: circles, arrows, strike-throughs and handwritten instructions. Read the handwriting, find the code that renders what was marked, and make the change. The dev server hot-reloads, so don't restart it.
When the change is made, call finish_annotation with the id so the iPad shows your summary, then call wait_for_annotation again to keep listening.
Returns "no annotation" on timeout; call it again to keep waiting.`,
    inputSchema: { timeout_seconds: z.number().int().min(1).max(3600).default(240) },
  },
  async ({ timeout_seconds }) => {
    const deadline = Date.now() + timeout_seconds * 1000;
    for (;;) {
      const claimed = await store.claimOldest();
      if (claimed) {
        const { id, meta } = claimed;
        const image = async (file: string) => ({
          type: "image" as const,
          data: (await readFile(file)).toString("base64"),
          mimeType: "image/png",
        });
        return {
          content: [
            { type: "text" as const, text: `Annotation ${id}\n${describeAnnotation(meta)}` },
            ...(await Promise.all(meta.shots.map((shot) => image(shot.image)))),
            ...(await Promise.all(meta.references.map((ref) => image(ref.image)))),
          ],
        };
      }
      if (Date.now() >= deadline) return { content: [{ type: "text" as const, text: "no annotation" }] };
      await new Promise((r) => setTimeout(r, 1000));
    }
  },
);

server.registerTool(
  "finish_annotation",
  {
    description: "Mark an annotation as handled. The summary (one short sentence) is shown on the iPad.",
    inputSchema: { id: z.string(), summary: z.string().max(300) },
  },
  async ({ id, summary }) => {
    if (!(await store.job(id))) return { content: [{ type: "text" as const, text: `Unknown annotation ${id}` }], isError: true };
    await store.finish(id, summary);
    return { content: [{ type: "text" as const, text: "Sent to the iPad." }] };
  },
);

await server.connect(new StdioServerTransport());
