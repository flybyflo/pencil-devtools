import type { JobView, Rect, Target } from "../relay/schema.ts";

type Point = { x: number; y: number; pressure: number };
type Stroke = Point[];

type PinnedRef = { refId: string; thumb: string; target: Target };

type DraftItem = { kind: "stroke"; stroke: Stroke; path: SVGPathElement } | { kind: "ref"; ref: PinnedRef };

type SavedJob = { id: string; path: string; regions: Target[]; strokes: Stroke[] };
type TrackedJob = SavedJob & { view: JobView; finishedAt: number | null };

type ReferenceDetail = { refId: string; thumb: string; x: number; y: number };

type BridgeMessage =
  | { type: "capture" }
  | {
      type: "send";
      captureId: string;
      clientId: string;
      url: string;
      viewport: { width: number; height: number };
      target: Target | null;
      references: { refId: string; target: Target }[];
    }
  | { type: "status"; ids: string[] };

type TouchWithType = Touch & { touchType?: "stylus" | "direct" };

type PencilApi = { send(): void; undo(): void; reference(detail: ReferenceDetail): void };

declare global {
  interface Window {
    webkit?: { messageHandlers: { pencil?: { postMessage(body: string): Promise<string> } } };
    __pencil?: PencilApi;
  }
}

const SVG_NS = "http://www.w3.org/2000/svg";
const JOBS_KEY = "pencil-overlay:jobs";
const POLL_MS = 2000;
const DONE_LINGER_MS = 6000;
const FAILED_LINGER_MS = 12000;

const STYLE = `
:host { all: initial; }
* { box-sizing: border-box; font-family: -apple-system, system-ui, sans-serif; }
svg { position: fixed; inset: 0; width: 100vw; height: 100vh; pointer-events: none; z-index: 2147483646; overflow: visible; }
.stroke { fill: none; stroke: #ff3b30; stroke-linecap: round; stroke-linejoin: round; }
.ghost .stroke { opacity: .35; }
.region { fill: none; stroke-width: 2.5; transition: fill .3s, stroke .3s; }
.region.waiting { stroke: #8e8e93; stroke-dasharray: 6 6; }
.region.working { stroke: #0a84ff; animation: pulse 1.4s ease-in-out infinite; }
.region.done { stroke: #30d158; fill: rgba(48, 209, 88, .12); }
.region.failed { stroke: #ff453a; fill: rgba(255, 69, 58, .08); }
.region.ref { stroke: #bf5af2; stroke-dasharray: 8 5; fill: rgba(191, 90, 242, .08); }
@keyframes pulse { 50% { stroke-opacity: .35; } }
.pins { position: fixed; inset: 0; pointer-events: none; z-index: 2147483646; }
.capturing .jobs, .capturing .pins { visibility: hidden; }
.pill { position: fixed; max-width: min(340px, calc(100vw - 16px)); font-size: 13px; line-height: 1.35; padding: 7px 11px; border-radius: 10px; background: #1c1c1e; color: #fff; box-shadow: 0 4px 16px rgba(0,0,0,.3); }
.pill.working { background: #0a84ff; }
.pill.done { background: #30d158; color: #000; }
.pill.failed { background: #ff453a; }
.pin { position: fixed; width: 128px; border-radius: 10px; overflow: hidden; border: 2px solid #bf5af2; box-shadow: 0 6px 20px rgba(0,0,0,.35); background: #1c1c1e; }
.pin img { display: block; width: 100%; }
.ref-label { font-size: 14px; font-weight: 800; fill: #bf5af2; paint-order: stroke; stroke: #fff; stroke-width: 3px; }
.status { position: fixed; right: 16px; bottom: 16px; z-index: 2147483647; font-size: 13px; background: #1c1c1e; color: #fff; border-radius: 10px; padding: 8px 12px; max-width: min(360px, calc(100vw - 32px)); box-shadow: 0 4px 16px rgba(0,0,0,.25); pointer-events: none; }
.status.failed { background: #ff453a; }
.status[hidden] { display: none; }
`;

const bridge = window.webkit?.messageHandlers.pencil;

async function call<T>(message: BridgeMessage): Promise<T> {
  if (!bridge) throw new Error("Not running inside the Pencil app.");
  return JSON.parse(await bridge.postMessage(JSON.stringify(message))) as T;
}

if (bridge && !window.__pencil) {
  if (document.body) mount();
  else document.addEventListener("DOMContentLoaded", mount, { once: true });
}

function mount() {
  const host = document.createElement("pencil-overlay");
  const shadow = host.attachShadow({ mode: "open" });
  shadow.innerHTML = `
    <style>${STYLE}</style>
    <div class="root">
      <svg class="refs"></svg>
      <svg class="jobs"></svg>
      <svg><g class="layer"></g></svg>
      <div class="pins"></div>
      <div class="status" hidden></div>
    </div>`;
  document.documentElement.appendChild(host);

  const $ = <T extends Element>(selector: string) => shadow.querySelector(selector) as T;
  const root = $<HTMLDivElement>(".root");
  const layer = $<SVGGElement>(".layer");
  const refsSvg = $<SVGSVGElement>(".refs");
  const jobsSvg = $<SVGSVGElement>(".jobs");
  const pins = $<HTMLDivElement>(".pins");
  const status = $<HTMLDivElement>(".status");

  let drawing: { pointerId: number; points: Point[]; path: SVGPathElement } | null = null;
  let draft: DraftItem[] = [];
  let sending = false;
  let polling = false;
  let draftId = newId();
  let lastStrokeEnd = 0;
  let jobs: TrackedJob[] = loadJobs();

  const isOurs = (e: Event) => e.composedPath().includes(host);
  const toDoc = (e: PointerEvent): Point => ({
    x: e.clientX + window.scrollX,
    y: e.clientY + window.scrollY,
    pressure: e.pointerType === "pen" ? e.pressure : 0.5,
  });
  const draftRefs = () => draft.flatMap((item) => (item.kind === "ref" ? [item.ref] : []));

  let statusTimer = 0;
  function showStatus(text: string, kind: "info" | "failed" = "info") {
    clearTimeout(statusTimer);
    status.textContent = text;
    status.className = `status ${kind}`;
    status.hidden = false;
    if (kind === "info") statusTimer = window.setTimeout(() => (status.hidden = true), 4000);
  }

  function syncScroll() {
    layer.setAttribute("transform", `translate(${-window.scrollX} ${-window.scrollY})`);
  }

  function onPointerDown(e: PointerEvent) {
    if (!e.isTrusted || isOurs(e) || drawing || sending || e.pointerType !== "pen") return;
    e.preventDefault();
    e.stopPropagation();
    const path = strokePath();
    layer.append(path);
    drawing = { pointerId: e.pointerId, points: [toDoc(e)], path };
    drawPath(path, drawing.points);
  }

  function onPointerMove(e: PointerEvent) {
    if (!drawing || e.pointerId !== drawing.pointerId) return;
    e.preventDefault();
    e.stopPropagation();
    for (const ev of e.getCoalescedEvents?.() ?? [e]) drawing.points.push(toDoc(ev));
    drawPath(drawing.path, drawing.points);
  }

  function onPointerUp(e: PointerEvent) {
    const d = drawing;
    if (!d || e.pointerId !== d.pointerId) return;
    e.preventDefault();
    e.stopPropagation();
    drawing = null;
    lastStrokeEnd = performance.now();
    if (e.type === "pointercancel") d.path.remove();
    else addDraft({ kind: "stroke", stroke: d.points, path: d.path });
  }

  function swallowClick(e: MouseEvent) {
    if (isOurs(e)) return;
    if (drawing || performance.now() - lastStrokeEnd < 400) {
      e.preventDefault();
      e.stopPropagation();
    }
  }

  function blockStylusScroll(e: TouchEvent) {
    if (isOurs(e)) return;
    if ([...e.changedTouches].some((t) => (t as TouchWithType).touchType === "stylus")) e.preventDefault();
  }

  function addDraft(item: DraftItem) {
    draft.push(item);
    draftId = newId();
    wake();
  }

  function removeDraftItems(items: DraftItem[]) {
    for (const item of items) if (item.kind === "stroke") item.path.remove();
    draft = draft.filter((item) => !items.includes(item));
    draftId = newId();
    wake();
  }

  function undo() {
    const last = draft.at(-1);
    if (last && !sending) removeDraftItems([last]);
  }

  function reference({ refId, thumb, x, y }: ReferenceDetail) {
    if (sending) return;
    const el = dropTarget(host, x, y);
    addDraft({ kind: "ref", ref: { refId, thumb, target: targetFor(el) } });
    showStatus(`Reference pinned to ${labelFor(el)}. Add ink if you like, then squeeze to send.`);
    wake();
  }

  async function send() {
    if (sending) return;
    if (drawing) {
      drawing.path.remove();
      drawing = null;
    }
    const items = [...draft];
    const clientId = draftId;
    if (items.length === 0) {
      showStatus("Nothing drawn yet.");
      return;
    }
    sending = true;
    try {
      const strokes = items.flatMap((item) => (item.kind === "stroke" ? [item.stroke] : []));
      const refs = items.flatMap((item) => (item.kind === "ref" ? [item.ref] : []));
      const target = strokes.length > 0 ? inkTarget(host, strokes) : null;

      root.classList.add("capturing");
      await nextPaint();
      const { captureId } = await call<{ captureId: string }>({ type: "capture" }).finally(() =>
        root.classList.remove("capturing"),
      );

      showStatus("Sending…");
      const view = await call<JobView>({
        type: "send",
        captureId,
        clientId,
        url: location.href,
        viewport: { width: window.innerWidth, height: window.innerHeight },
        target,
        references: refs.map(({ refId, target }) => ({ refId, target })),
      });
      const regions = [...(target ? [target] : []), ...refs.map((ref) => ref.target)];
      jobs.push({ id: view.id, path: location.pathname, regions, strokes, view, finishedAt: null });
      saveJobs(jobs);
      removeDraftItems(items);
      status.hidden = true;
      schedulePoll();
    } catch (err) {
      showStatus(`Send failed: ${err instanceof Error ? err.message : String(err)}`, "failed");
    } finally {
      sending = false;
    }
  }

  let pollTimer = 0;
  function schedulePoll() {
    clearTimeout(pollTimer);
    if (jobs.some((job) => job.finishedAt === null)) pollTimer = window.setTimeout(() => void poll(), POLL_MS);
  }

  async function poll() {
    if (polling) return;
    polling = true;
    const open = jobs.filter((job) => job.finishedAt === null);
    const views = await call<(JobView | null)[]>({ type: "status", ids: open.map((job) => job.id) })
      .catch(() => null)
      .finally(() => (polling = false));
    views?.forEach((view, i) => {
      const job = open[i];
      if (job.finishedAt !== null) return;
      if (!view) job.finishedAt = 0;
      else {
        job.view = view;
        if (view.state === "done" || view.state === "failed") job.finishedAt = Date.now();
      }
    });
    saveJobs(jobs.filter((job) => job.finishedAt === null));
    wake();
    schedulePoll();
  }

  const jobNodes = new Map<string, { group: SVGGElement; ghost: SVGGElement; pill: HTMLDivElement }>();
  const refNodes = new Map<PinnedRef, { rect: SVGRectElement; label: SVGTextElement; pin: HTMLDivElement }>();
  let frame = 0;

  function wake() {
    if (!frame) frame = requestAnimationFrame(paint);
  }

  function paint() {
    frame = 0;
    const now = Date.now();
    jobs = jobs.filter((job) => {
      if (job.finishedAt === null) return true;
      const linger = job.view.state === "failed" ? FAILED_LINGER_MS : DONE_LINGER_MS;
      return now - job.finishedAt < linger;
    });

    const here = jobs.filter((job) => job.path === location.pathname);
    for (const [id, nodes] of jobNodes) {
      if (here.some((job) => job.id === id)) continue;
      nodes.group.remove();
      nodes.pill.remove();
      jobNodes.delete(id);
    }
    for (const job of here) paintJob(job);

    const refs = draftRefs();
    for (const [ref, nodes] of refNodes) {
      if (refs.includes(ref)) continue;
      nodes.rect.remove();
      nodes.label.remove();
      nodes.pin.remove();
      refNodes.delete(ref);
    }
    refs.forEach((ref, i) => paintRef(ref, i));

    if (jobs.length > 0 || refs.length > 0) frame = requestAnimationFrame(paint);
  }

  function paintJob(job: TrackedJob) {
    let nodes = jobNodes.get(job.id);
    if (!nodes) {
      const group = document.createElementNS(SVG_NS, "g");
      const ghost = document.createElementNS(SVG_NS, "g");
      ghost.setAttribute("class", "ghost");
      for (const stroke of job.strokes) {
        const path = strokePath();
        drawPath(path, stroke);
        ghost.append(path);
      }
      group.append(ghost);
      for (let i = 0; i < job.regions.length; i++) group.append(document.createElementNS(SVG_NS, "rect"));
      jobsSvg.append(group);
      const pill = document.createElement("div");
      pins.append(pill);
      nodes = { group, ghost, pill };
      jobNodes.set(job.id, nodes);
    }
    const { state, text } = job.view;
    const rects = job.regions.map(locate);
    const shift = job.regions[0] ? anchorShift(job.regions[0]) : { x: 0, y: 0 };
    nodes.ghost.setAttribute("transform", `translate(${shift.x - window.scrollX} ${shift.y - window.scrollY})`);
    nodes.group.querySelectorAll("rect").forEach((rect, i) => placeRect(rect, rects[i], `region ${state}`));
    nodes.pill.className = `pill ${state}`;
    nodes.pill.textContent = state === "done" ? `✓ ${text}` : text;
    placeAbove(nodes.pill, rects[0] ?? { x: 16, y: 56, width: 0, height: 0 });
  }

  function paintRef(ref: PinnedRef, index: number) {
    let nodes = refNodes.get(ref);
    if (!nodes) {
      const rect = document.createElementNS(SVG_NS, "rect");
      const label = document.createElementNS(SVG_NS, "text");
      label.setAttribute("class", "ref-label");
      refsSvg.append(rect, label);
      const pin = document.createElement("div");
      pin.className = "pin";
      const img = document.createElement("img");
      img.src = ref.thumb;
      pin.append(img);
      pins.append(pin);
      nodes = { rect, label, pin };
      refNodes.set(ref, nodes);
    }
    const box = locate(ref.target);
    placeRect(nodes.rect, box, "region ref");
    nodes.label.textContent = `REF ${index + 1}`;
    nodes.label.setAttribute("x", String(box.x - 4));
    nodes.label.setAttribute("y", String(Math.max(box.y - 12, 16)));
    nodes.pin.style.left = `${clamp(box.x + box.width - 136, 8, window.innerWidth - 136)}px`;
    nodes.pin.style.top = `${clamp(box.y + 8, 8, window.innerHeight - 100)}px`;
  }

  const capture = { capture: true, passive: false } as const;
  window.addEventListener("pointerdown", onPointerDown, capture);
  window.addEventListener("pointermove", onPointerMove, capture);
  window.addEventListener("pointerup", onPointerUp, capture);
  window.addEventListener("pointercancel", onPointerUp, capture);
  window.addEventListener("click", swallowClick, capture);
  window.addEventListener("touchstart", blockStylusScroll, capture);
  window.addEventListener("touchmove", blockStylusScroll, capture);
  window.addEventListener("scroll", syncScroll, { passive: true });
  window.__pencil = { send: () => void send(), undo, reference };

  syncScroll();
  wake();
  void poll();
}

function newId() {
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const hex = [...b].map((n) => n.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function nextPaint() {
  return new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
}

function loadJobs(): TrackedJob[] {
  try {
    const saved = JSON.parse(localStorage.getItem(JOBS_KEY) ?? "[]") as SavedJob[];
    if (!Array.isArray(saved)) return [];
    return saved.map((job) => ({ ...job, path: job.path ?? "/", view: { id: job.id, state: "waiting", text: "Checking…" }, finishedAt: null }));
  } catch {
    return [];
  }
}

function saveJobs(jobs: TrackedJob[]) {
  const saved: SavedJob[] = jobs.map(({ id, path, regions, strokes }) => ({ id, path, regions, strokes }));
  try {
    localStorage.setItem(JOBS_KEY, JSON.stringify(saved));
  } catch {}
}

function strokePath() {
  const path = document.createElementNS(SVG_NS, "path");
  path.setAttribute("class", "stroke");
  return path;
}

function drawPath(path: SVGPathElement, points: Point[]) {
  const avg = points.reduce((sum, p) => sum + p.pressure, 0) / points.length;
  path.setAttribute("d", points.map((p, i) => `${i === 0 ? "M" : "L"}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(""));
  path.setAttribute("stroke-width", (1.5 + avg * 4).toFixed(2));
}

function placeRect(rect: SVGRectElement, box: Rect | undefined, className: string) {
  if (!box) return;
  const pad = 6;
  rect.setAttribute("class", className);
  rect.setAttribute("x", String(box.x - pad));
  rect.setAttribute("y", String(box.y - pad));
  rect.setAttribute("width", String(box.width + pad * 2));
  rect.setAttribute("height", String(box.height + pad * 2));
  rect.setAttribute("rx", "12");
}

function placeAbove(el: HTMLElement, box: Rect) {
  const above = box.y - 14 > 40;
  el.style.left = `${clamp(box.x - 6, 8, window.innerWidth - 200)}px`;
  el.style.top = `${above ? box.y - 14 : box.y + 14}px`;
  el.style.transform = above ? "translateY(-100%)" : "none";
}

const clamp = (n: number, min: number, max: number) => Math.min(Math.max(n, min), Math.max(min, max));

function docRect(el: Element): Rect {
  const r = el.getBoundingClientRect();
  return { x: r.left + window.scrollX, y: r.top + window.scrollY, width: r.width, height: r.height };
}

function query(selector: string) {
  try {
    return document.querySelector(selector);
  } catch {
    return null;
  }
}

const sameRect = (a: Rect, b: Rect) => a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;

function anchorShift(t: Target) {
  const el = query(t.selector);
  if (!el) return { x: 0, y: 0 };
  const now = docRect(el);
  return { x: now.x - t.anchor.x, y: now.y - t.anchor.y };
}

function locate(t: Target): Rect {
  const el = query(t.selector);
  if (el && sameRect(t.region, t.anchor)) {
    const r = el.getBoundingClientRect();
    return { x: r.left, y: r.top, width: r.width, height: r.height };
  }
  const shift = anchorShift(t);
  return { ...t.region, x: t.region.x + shift.x - window.scrollX, y: t.region.y + shift.y - window.scrollY };
}

function selectorFor(el: Element): string {
  const parts: string[] = [];
  for (let node: Element | null = el; node && node !== document.body; node = node.parentElement) {
    if (node.id) {
      parts.unshift(`#${CSS.escape(node.id)}`);
      return parts.join(" > ");
    }
    const tag = node.localName;
    const same = node.parentElement ? [...node.parentElement.children].filter((c) => c.localName === tag) : [node];
    parts.unshift(same.length > 1 ? `${tag}:nth-of-type(${same.indexOf(node) + 1})` : tag);
  }
  return ["body", ...parts].join(" > ");
}

function labelFor(el: Element): string {
  const cls = el.classList[0] ? `.${el.classList[0]}` : "";
  const text = (el.textContent ?? "").replaceAll("\n", " ").trim().slice(0, 50);
  return text ? `${el.localName}${cls} "${text}"` : `${el.localName}${cls}`;
}

function targetFor(el: Element, region?: Rect): Target {
  const anchor = docRect(el);
  return { selector: selectorFor(el), label: labelFor(el), anchor, region: region ?? anchor };
}

function hitElements(host: Element, x: number, y: number) {
  return document
    .elementsFromPoint(x, y)
    .filter((el) => el !== host && el !== document.documentElement && el !== document.body);
}

function inkTarget(host: Element, strokes: Stroke[]): Target {
  const points = strokes.flat();
  const box = bounds(points);
  const step = Math.max(1, Math.floor(points.length / 48));
  const samples = [...points.filter((_, i) => i % step === 0), { x: box.x + box.width / 2, y: box.y + box.height / 2 }];
  const candidates = new Set<Element>();
  for (const p of samples) {
    for (const el of hitElements(host, p.x - window.scrollX, p.y - window.scrollY)) candidates.add(el);
  }
  let best: { el: Element; score: number } | null = null;
  for (const el of candidates) {
    const score = overlap(docRect(el), box);
    if (!best || score > best.score) best = { el, score };
  }
  if (!best) return targetFor(document.body, box);
  return best.score >= 0.3 ? targetFor(best.el) : targetFor(best.el, box);
}

function dropTarget(host: Element, x: number, y: number): Element {
  const hits = hitElements(host, x, y);
  return hits.find((el) => el.localName !== "main" && el.clientHeight >= 60 && el.clientWidth >= 120) ?? hits[0] ?? document.body;
}

function bounds(points: { x: number; y: number }[]): Rect {
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
}

function overlap(a: Rect, b: Rect) {
  const w = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  if (w <= 0 || h <= 0) return 0;
  const inter = w * h;
  return inter / (a.width * a.height + b.width * b.height - inter);
}
