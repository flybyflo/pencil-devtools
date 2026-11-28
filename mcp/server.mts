import { readFile } from "node:fs/promises";
import path from "node:path";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { annotationStore } from "../src/pencil/store.ts";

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
        const png = await readFile(store.imagePath(id));
        return {
          content: [
            {
              type: "text" as const,
              text: `Annotation ${id}\nPage: ${meta.url} (viewport ${meta.viewport.width}x${meta.viewport.height})\nImage file: ${store.imagePath(id)}\nRed ink is the user's markup and handwriting.`,
            },
            { type: "image" as const, data: png.toString("base64"), mimeType: "image/png" },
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
