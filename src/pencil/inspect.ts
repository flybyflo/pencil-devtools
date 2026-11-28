import type { Point, Rect, StrokeKind, Target } from "./schema";

export function boundsOf(points: Point[]): Rect {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of points) {
    minX = Math.min(minX, p.x);
    minY = Math.min(minY, p.y);
    maxX = Math.max(maxX, p.x);
    maxY = Math.max(maxY, p.y);
  }
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}

export function classifyStroke(points: Point[]): StrokeKind {
  const b = boundsOf(points);
  const size = Math.max(b.width, b.height);
  if (size < 14) return "tap";
  const first = points[0];
  const last = points[points.length - 1];
  const gap = Math.hypot(last.x - first.x, last.y - first.y);
  if (gap < size * 0.35 && Math.min(b.width, b.height) > 16) return "circle";
  let length = 0;
  for (let i = 1; i < points.length; i++) {
    length += Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
  }
  const straightness = Math.hypot(last.x - first.x, last.y - first.y) / length;
  return straightness > 0.6 ? "arrow" : "scribble";
}

type Inspectable = { kind: StrokeKind; points: Point[] };

export function findTargets(stroke: Inspectable, strokeIndex: number, ignore: Element): Target[] {
  const toClient = (p: { x: number; y: number }) => ({ x: p.x - window.scrollX, y: p.y - window.scrollY });
  const hit = (x: number, y: number) =>
    document.elementsFromPoint(x, y).filter((el) => el !== ignore && el !== document.documentElement && el !== document.body);

  if (stroke.kind === "circle" || stroke.kind === "scribble") {
    const docBounds = boundsOf(stroke.points);
    const origin = toClient(docBounds);
    const area = { ...docBounds, x: origin.x, y: origin.y };
    const enclosed = enclosedElements(area, hit);
    if (enclosed.length > 0) return enclosed.slice(0, 8).map((el) => describe(el, strokeIndex));
    const center = hit(area.x + area.width / 2, area.y + area.height / 2)[0];
    return center ? [describe(center, strokeIndex)] : [];
  }

  const anchor = stroke.kind === "arrow" ? stroke.points[stroke.points.length - 1] : stroke.points[0];
  const { x, y } = toClient(anchor);
  const el = hit(x, y)[0];
  return el ? [describe(el, strokeIndex)] : [];
}

function enclosedElements(area: Rect, hit: (x: number, y: number) => Element[]): Element[] {
  const steps = 10;
  const candidates = new Set<Element>();
  for (let i = 0; i <= steps; i++) {
    for (let j = 0; j <= steps; j++) {
      for (const el of hit(area.x + (area.width * i) / steps, area.y + (area.height * j) / steps)) {
        candidates.add(el);
      }
    }
  }
  const inside = [...candidates].filter((el) => {
    const r = el.getBoundingClientRect();
    const elArea = r.width * r.height;
    if (elArea < 16) return false;
    const w = Math.min(r.right, area.x + area.width) - Math.max(r.left, area.x);
    const h = Math.min(r.bottom, area.y + area.height) - Math.max(r.top, area.y);
    return w > 0 && h > 0 && (w * h) / elArea >= 0.75;
  });
  const insideSet = new Set(inside);
  return inside.filter((el) => {
    for (let p = el.parentElement; p; p = p.parentElement) if (insideSet.has(p)) return false;
    return true;
  });
}

function describe(el: Element, strokeIndex: number): Target {
  const r = el.getBoundingClientRect();
  const attributes: Record<string, string> = {};
  for (const name of ["id", "class", "href", "role", "aria-label", "data-testid", "name", "type", "src", "alt"]) {
    const value = el.getAttribute(name);
    if (value) attributes[name] = value.slice(0, 200);
  }
  const text = (el instanceof HTMLElement ? el.innerText : (el.textContent ?? "")).replace(/\s+/g, " ").trim();
  return {
    strokeIndex,
    tag: el.tagName.toLowerCase(),
    selector: selectorFor(el),
    text: text.slice(0, 160),
    rect: { x: r.left + window.scrollX, y: r.top + window.scrollY, width: r.width, height: r.height },
    components: reactComponents(el),
    attributes,
  };
}

function selectorFor(el: Element): string {
  const parts: string[] = [];
  for (let node: Element | null = el; node && node !== document.body && parts.length < 5; node = node.parentElement) {
    if (node.id) {
      parts.unshift(`#${CSS.escape(node.id)}`);
      break;
    }
    let part = node.tagName.toLowerCase();
    const parent: Element | null = node.parentElement;
    if (parent) {
      const same = [...parent.children].filter((c) => c.tagName === node!.tagName);
      if (same.length > 1) part += `:nth-of-type(${same.indexOf(node) + 1})`;
    }
    parts.unshift(part);
  }
  return parts.join(" > ");
}

const FRAMEWORK_COMPONENTS = new Set([
  "AppRouter",
  "ClientPageRoot",
  "ClientSegmentRoot",
  "ErrorBoundary",
  "ErrorBoundaryHandler",
  "HTTPAccessFallbackBoundary",
  "HTTPAccessFallbackErrorBoundary",
  "InnerLayoutRouter",
  "InnerScrollAndFocusHandler",
  "InnerScrollHandler",
  "ScrollHandler",
  "TemplateContext",
  "LoadingBoundary",
  "OuterLayoutRouter",
  "RedirectBoundary",
  "RedirectErrorBoundary",
  "RenderFromTemplateContext",
  "ScrollAndFocusHandler",
  "SegmentViewNode",
  "SegmentStateProvider",
  "SegmentBoundaryTriggerNode",
  "LayoutRouterContext",
  "DevRootHTTPAccessFallbackBoundary",
  "Router",
  "HotReload",
  "ServerRoot",
  "Root",
  "PencilDevTools",
]);

type Fiber = {
  type: unknown;
  return: Fiber | null;
  _debugInfo?: Array<{ name?: string }> | null;
};

function componentName(type: unknown): string | undefined {
  if (typeof type === "function") {
    const fn = type as { displayName?: string; name?: string };
    return fn.displayName || fn.name || undefined;
  }
  if (type && typeof type === "object") {
    const wrapped = type as { displayName?: string; render?: unknown; type?: unknown };
    return wrapped.displayName || componentName(wrapped.render) || componentName(wrapped.type);
  }
  return undefined;
}

function reactComponents(el: Element): string[] {
  const key = Object.keys(el).find((k) => k.startsWith("__reactFiber$"));
  if (!key) return [];
  const names: string[] = [];
  const push = (name: string | undefined) => {
    if (!name || FRAMEWORK_COMPONENTS.has(name) || names.includes(name)) return;
    names.push(name);
  };
  for (let fiber = (el as unknown as Record<string, Fiber>)[key]; fiber && names.length < 6; fiber = fiber.return!) {
    push(componentName(fiber.type));
    for (const info of fiber._debugInfo ?? []) push(info.name);
  }
  return names;
}
