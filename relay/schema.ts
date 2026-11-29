import { z } from "zod";

const Rect = z.object({ x: z.number(), y: z.number(), width: z.number(), height: z.number() });

export const Target = z.object({
  selector: z.string(),
  label: z.string(),
  anchor: Rect,
  region: Rect,
});

export const Reference = z.object({
  imagePng: z.string().startsWith("data:image/png;base64,"),
  sourceUrl: z.string(),
  styles: z.array(z.record(z.string(), z.string())).max(20),
  target: Target.nullable(),
});

export const Shot = z.object({
  imagePng: z.string().startsWith("data:image/png;base64,"),
  scrollY: z.number(),
  target: Target.nullable(),
});

export const AnnotationInput = z.object({
  clientId: z.uuid(),
  projectKey: z.string(),
  url: z.string(),
  viewport: z.object({ width: z.number(), height: z.number() }),
  shots: z.array(Shot).min(1).max(6),
  references: z.array(Reference).max(6),
});

export type Rect = z.infer<typeof Rect>;
export type Target = z.infer<typeof Target>;
export type Reference = z.infer<typeof Reference>;
export type Shot = z.infer<typeof Shot>;
export type AnnotationInput = z.infer<typeof AnnotationInput>;

export const JobView = z.object({
  id: z.string(),
  state: z.enum(["waiting", "working", "done", "failed"]),
  text: z.string(),
});

export type JobView = z.infer<typeof JobView>;
