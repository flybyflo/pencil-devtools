import { z } from "zod";

const Rect = z.object({ x: z.number(), y: z.number(), width: z.number(), height: z.number() });

const Point = z.object({ x: z.number(), y: z.number(), pressure: z.number() });

export const StrokeKind = z.enum(["circle", "arrow", "tap", "scribble"]);

const Stroke = z.object({
  kind: StrokeKind,
  pointerType: z.string(),
  bounds: Rect,
  points: z.array(Point).max(2000),
});

const Target = z.object({
  strokeIndex: z.number().int(),
  tag: z.string(),
  selector: z.string(),
  text: z.string(),
  rect: Rect,
  components: z.array(z.string()),
  attributes: z.record(z.string(), z.string()),
});

export const AnnotationInput = z.object({
  url: z.string(),
  title: z.string(),
  note: z.string().max(10_000),
  viewport: z.object({
    width: z.number(),
    height: z.number(),
    scrollX: z.number(),
    scrollY: z.number(),
    devicePixelRatio: z.number(),
  }),
  userAgent: z.string(),
  strokes: z.array(Stroke).min(1).max(200),
  targets: z.array(Target).max(100),
  imagePng: z.string().startsWith("data:image/png;base64,"),
});

export type Rect = z.infer<typeof Rect>;
export type Point = z.infer<typeof Point>;
export type StrokeKind = z.infer<typeof StrokeKind>;
export type Stroke = z.infer<typeof Stroke>;
export type Target = z.infer<typeof Target>;
export type AnnotationInput = z.infer<typeof AnnotationInput>;
