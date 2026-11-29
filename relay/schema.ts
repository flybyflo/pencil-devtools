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

export const AnnotationInput = z.object({
  clientId: z.uuid(),
  url: z.string(),
  viewport: z.object({ width: z.number(), height: z.number() }),
  imagePng: z.string().startsWith("data:image/png;base64,"),
  target: Target.nullable(),
  references: z.array(Reference).max(6),
});

export type Rect = z.infer<typeof Rect>;
export type Target = z.infer<typeof Target>;
export type Reference = z.infer<typeof Reference>;
export type AnnotationInput = z.infer<typeof AnnotationInput>;

export const JobView = z.object({
  id: z.string(),
  state: z.enum(["waiting", "working", "done", "failed"]),
  text: z.string(),
});

export type JobView = z.infer<typeof JobView>;
