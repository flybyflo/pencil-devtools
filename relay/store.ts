import { randomBytes } from "node:crypto";
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import type { Reference, Shot, Target } from "./schema.ts";

export type JobStatus = "queued" | "claimed" | "done" | "failed";

export type Job = { id: string; status: JobStatus; summary: string };

export type ReferenceFile = { image: string; styles: string; sourceUrl: string; target: Target | null };

export type ShotFile = { image: string; scrollY: number; target: Target | null };

export type Meta = {
  url: string;
  viewport: { width: number; height: number };
  createdAt: string;
  target: Target | null;
  shots: ShotFile[];
  references: ReferenceFile[];
};

type NewMeta = Omit<Meta, "references" | "shots" | "target">;

type Ext = "png" | "json" | "claimed" | "reply.txt" | "error.txt" | "run" | "hidden";

export function annotationStore(root: string) {
  const dir = path.join(root, ".annotations");
  const file = (id: string, ext: Ext) => path.join(dir, `${id}.${ext}`);
  const exists = (p: string) => readFile(p).then(() => true, () => false);
  const creating = new Map<string, Promise<{ id: string; meta: Meta; isNew: boolean }>>();

  return {
    dir,
    imagePath: (id: string) => file(id, "png"),
    replyPath: (id: string) => file(id, "reply.txt"),

    claim: (id: string) => writeFile(file(id, "claimed"), new Date().toISOString(), { flag: "wx" }).then(() => true, () => false),

    add(clientId: string, meta: NewMeta, shots: Shot[], references: Reference[]): Promise<{ id: string; meta: Meta; isNew: boolean }> {
      const inFlight = creating.get(clientId);
      if (inFlight) return inFlight.then((added) => ({ ...added, isNew: false }));
      const created = this.create(clientId, meta, shots, references).finally(() => creating.delete(clientId));
      creating.set(clientId, created);
      return created;
    },

    async create(clientId: string, meta: NewMeta, shots: Shot[], references: Reference[]): Promise<{ id: string; meta: Meta; isNew: boolean }> {
      await mkdir(dir, { recursive: true });
      const id = `${meta.createdAt.replaceAll(":", "-").replace(".", "-")}-${randomBytes(2).toString("hex")}`;
      const seen = path.join(dir, `${clientId}.client`);
      const existing = await readFile(seen, "utf8").then((s) => s.trim(), () => null);
      const saved = existing ? await this.meta(existing).catch(() => null) : null;
      if (existing && saved) return { id: existing, meta: saved, isNew: false };
      const refs = await Promise.all(
        references.map(async (ref, i) => {
          const base = path.join(dir, `${id}.ref-${i + 1}`);
          await writeFile(`${base}.png`, decodePng(ref.imagePng));
          await writeFile(`${base}.styles.json`, JSON.stringify({ sourceUrl: ref.sourceUrl, elements: ref.styles }, null, 2));
          return { image: `${base}.png`, styles: `${base}.styles.json`, sourceUrl: ref.sourceUrl, target: ref.target };
        }),
      );
      const shotFiles = await Promise.all(
        shots.map(async (shot, i) => {
          const image = i === 0 ? file(id, "png") : path.join(dir, `${id}.shot-${i + 1}.png`);
          await writeFile(image, decodePng(shot.imagePng));
          return { image, scrollY: shot.scrollY, target: shot.target };
        }),
      );
      const target = shots.find((shot) => shot.target)?.target ?? null;
      const full: Meta = { ...meta, target, shots: shotFiles, references: refs };
      await writeFile(file(id, "json"), JSON.stringify(full, null, 2));
      await writeFile(seen, id);
      return { id, meta: full, isNew: true };
    },

    async meta(id: string): Promise<Meta> {
      const saved = JSON.parse(await readFile(file(id, "json"), "utf8")) as Partial<Meta>;
      const meta = { target: null, references: [], shots: [], ...saved } as Meta;
      if (meta.shots.length === 0) meta.shots = [{ image: file(id, "png"), scrollY: 0, target: meta.target }];
      return meta;
    },

    async ids(): Promise<string[]> {
      return (await readdir(dir).catch(() => []))
        .filter((f) => f.endsWith(".json") && !f.includes(".ref-"))
        .map((f) => f.slice(0, -".json".length))
        .sort();
    },

    hide: (id: string) => writeFile(file(id, "hidden"), new Date().toISOString()),

    async job(id: string): Promise<Job | null> {
      if (!(await exists(file(id, "json"))) || (await exists(file(id, "hidden")))) return null;
      const reply = await readFile(file(id, "reply.txt"), "utf8").catch(() => null);
      if (reply !== null) return { id, status: "done", summary: reply.trim() };
      const error = await readFile(file(id, "error.txt"), "utf8").catch(() => null);
      if (error !== null) return { id, status: "failed", summary: error.trim() };
      return { id, status: (await exists(file(id, "claimed"))) ? "claimed" : "queued", summary: "" };
    },

    async claimOldest(): Promise<{ id: string; meta: Meta } | null> {
      for (const id of await this.ids()) {
        if ((await this.job(id))?.status !== "queued") continue;
        if (!(await this.claim(id))) continue;
        return { id, meta: await this.meta(id) };
      }
      return null;
    },

    finish: (id: string, summary: string) => writeFile(file(id, "reply.txt"), summary),
    fail: (id: string, error: string) => writeFile(file(id, "error.txt"), error),
    setRun: (id: string, runId: string) => writeFile(file(id, "run"), runId),
    claimedAt: (id: string) => readFile(file(id, "claimed"), "utf8").then((s) => Date.parse(s.trim()), () => Number.NaN),
    run: (id: string) => readFile(file(id, "run"), "utf8").then((s) => s.trim(), () => null),
  };
}

const decodePng = (dataUrl: string) => Buffer.from(dataUrl.slice("data:image/png;base64,".length), "base64");
