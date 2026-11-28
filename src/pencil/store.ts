import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

export type JobStatus = "queued" | "claimed" | "done";

export type Job = { id: string; status: JobStatus; summary: string };

export type Meta = { url: string; viewport: { width: number; height: number }; createdAt: string };

export function annotationStore(root: string) {
  const dir = path.join(root, ".annotations");
  const file = (id: string, ext: "png" | "json" | "claimed" | "reply.txt") => path.join(dir, `${id}.${ext}`);
  const exists = (p: string) => readFile(p).then(() => true, () => false);

  return {
    dir,
    imagePath: (id: string) => file(id, "png"),
    replyPath: (id: string) => file(id, "reply.txt"),

    claim: (id: string) => writeFile(file(id, "claimed"), new Date().toISOString(), { flag: "wx" }).then(() => true, () => false),

    async add(meta: Meta, png: Buffer): Promise<string> {
      await mkdir(dir, { recursive: true });
      const id = meta.createdAt.replaceAll(":", "-").replace(".", "-");
      await writeFile(file(id, "png"), png);
      await writeFile(file(id, "json"), JSON.stringify(meta, null, 2));
      return id;
    },

    async job(id: string): Promise<Job | null> {
      if (!(await exists(file(id, "json")))) return null;
      const reply = await readFile(file(id, "reply.txt"), "utf8").catch(() => null);
      if (reply !== null) return { id, status: "done", summary: reply };
      return { id, status: (await exists(file(id, "claimed"))) ? "claimed" : "queued", summary: "" };
    },

    async claimOldest(): Promise<{ id: string; meta: Meta } | null> {
      const ids = (await readdir(dir).catch(() => []))
        .filter((f) => f.endsWith(".json"))
        .map((f) => f.slice(0, -".json".length))
        .sort();
      for (const id of ids) {
        if ((await this.job(id))?.status !== "queued") continue;
        if (!(await this.claim(id))) continue;
        return { id, meta: JSON.parse(await readFile(file(id, "json"), "utf8")) as Meta };
      }
      return null;
    },

    finish: (id: string, summary: string) => writeFile(file(id, "reply.txt"), summary),
  };
}
