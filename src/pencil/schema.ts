import { z } from "zod";

export const AnnotationInput = z.object({
  url: z.string(),
  viewport: z.object({ width: z.number(), height: z.number() }),
  imagePng: z.string().startsWith("data:image/png;base64,"),
});

export type AnnotationInput = z.infer<typeof AnnotationInput>;

export type JobStatus = "queued" | "running" | "done" | "failed";

export type Job = { id: string; status: JobStatus; summary: string };
