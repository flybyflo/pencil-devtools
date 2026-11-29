import type { JobView, Rect, Target } from "../relay/schema.ts";

type Point = { x: number; y: number; pressure: number };
type Stroke = Point[];

type Sticker = { refId: string; box: Rect; el: HTMLDivElement };

type DraftItem = { kind: "stroke"; stroke: Stroke; path: SVGPathElement } | { kind: "ref"; sticker: Sticker };

type GhostSticker = { image: string; box: Rect; label: string };
type SavedJob = { id: string; path: string; regions: Target[]; strokes: Stroke[]; stickers: GhostSticker[] };
type TrackedJob = SavedJob & { view: JobView; finishedAt: number | null };

type ReferenceDetail = { refId: string; image: string; x: number; y: number; width: number; height: number };

type BridgeMessage =
  | { type: "capture"; mode: "visible" }
  | { type: "capture"; mode: "areas"; areas: Rect[] }
  | {
      type: "send";
      clientId: string;
      url: string;
      viewport: { width: number; height: number };
      shots: { captureId: string; scrollY: number; target: Target | null }[];
      references: { refId: string; target: Target | null }[];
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

const STYLE = `
:host { all: initial; }
* { box-sizing: border-box; font-family: -apple-system, system-ui, sans-serif; }
svg { position: absolute; left: 0; top: 0; pointer-events: none; z-index: 2147483646; overflow: visible; }
.stroke { fill: none; stroke: #ff3b30; stroke-linecap: round; stroke-linejoin: round; }
.ghost .stroke { opacity: .35; }
@keyframes pulse { 50% { stroke-opacity: .35; } }
.pins { position: absolute; left: 0; top: 0; width: 0; height: 0; pointer-events: none; z-index: 2147483646; }
.capturing .jobs, .capturing .pins { visibility: hidden; }
.waiting { --tint: 99, 99, 112; }
.working { --tint: 10, 132, 255; }
.done { --tint: 48, 209, 88; }
.failed { --tint: 255, 69, 58; }
.box {
  position: absolute; border-radius: 20px; pointer-events: none;
  background: rgba(var(--tint), .06);
  box-shadow: 0 0 0 1.5px rgba(var(--tint), .8), 0 14px 44px rgba(var(--tint), .3), inset 0 0 28px rgba(var(--tint), .12);
  transition: background .4s, box-shadow .4s, opacity .35s, transform .35s;
}
.box::before, .box::after {
  content: ""; position: absolute; inset: -7px; border-radius: 27px; padding: 7px; pointer-events: none;
  -webkit-mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0); -webkit-mask-composite: xor;
  mask: linear-gradient(#000 0 0) content-box exclude, linear-gradient(#000 0 0);
}
.box::before {
  background: linear-gradient(135deg, rgba(255,255,255,.55), rgba(var(--tint), .18) 45%, rgba(255,255,255,.3));
}
.box.working::after {
  background: linear-gradient(110deg, transparent 42%, rgba(255,255,255,.95) 50%, transparent 58%) 0 0 / 300% 100% no-repeat;
  animation: sweep 1.8s linear infinite;
}
.box.waiting::before { opacity: .55; }
.box.flash { background: rgba(var(--tint), .12); animation: flash 1.5s ease forwards; }
@keyframes flash { 0% { opacity: 0; transform: scale(1.02); } 15% { opacity: 1; transform: none; } 70% { opacity: 1; } 100% { opacity: 0; } }
@keyframes sweep { from { background-position: 150% 0; } to { background-position: -150% 0; } }
@keyframes spin { to { transform: rotate(360deg); } }
.stack {
  position: fixed; right: 16px; bottom: 16px; z-index: 2147483647;
  display: flex; flex-direction: column; align-items: flex-end; gap: 8px;
  max-width: min(380px, calc(100vw - 32px)); pointer-events: none;
}
.capturing .stack .pill, .capturing .status { visibility: hidden; }
.pill {
  position: relative; display: flex; align-items: center; gap: 9px;
  max-width: min(360px, calc(100vw - 16px)); padding: 9px 14px 9px 11px; border-radius: 18px;
  font-size: 13px; line-height: 1.35; color: #fff; text-shadow: 0 1px 1px rgba(0,0,0,.18);
  background: linear-gradient(180deg, rgba(var(--tint), .62), rgba(var(--tint), .42));
  -webkit-backdrop-filter: blur(22px) saturate(190%); backdrop-filter: blur(22px) saturate(190%);
  box-shadow: inset 0 1px 0 rgba(255,255,255,.55), inset 0 0 0 .5px rgba(255,255,255,.35), 0 10px 30px rgba(0,0,0,.22), 0 2px 6px rgba(0,0,0,.12);
  pointer-events: auto; cursor: pointer; transition: opacity .35s, transform .35s;
}
.pill .icon { flex: none; display: grid; place-items: center; width: 16px; height: 16px; font-size: 12px; font-weight: 800; }
.pill.waiting .icon::before { content: ""; width: 7px; height: 7px; border-radius: 50%; background: #fff; opacity: .8; }
.pill.working .icon { width: 13px; height: 13px; border-radius: 50%; border: 2px solid rgba(255,255,255,.35); border-top-color: #fff; animation: spin .8s linear infinite; }
.pill.done .icon::before { content: "✓"; }
.pill.failed .icon::before { content: "!"; }
.pill .text { flex: 1; }
.pill .hint { flex: none; font-size: 11px; opacity: .78; }
.pill .hint:empty { display: none; }
.box.leaving, .pill.leaving { opacity: 0; transform: scale(.96); }
.stickers { position: absolute; left: 0; top: 0; width: 0; height: 0; z-index: 2147483645; }
.sticker { position: absolute; border-radius: 16px; border: 3px solid #bf5af2; background: #1c1c1e; box-shadow: 0 12px 32px rgba(0,0,0,.35); touch-action: none; pointer-events: auto; transition: box-shadow .15s, transform .15s, opacity .2s; }
.sticker img { display: block; width: 100%; height: 100%; object-fit: cover; border-radius: 13px; pointer-events: none; -webkit-user-drag: none; }
.sticker span { position: absolute; top: -13px; left: -10px; font-size: 12px; font-weight: 800; color: #fff; background: #bf5af2; border-radius: 8px; padding: 3px 7px; box-shadow: 0 2px 8px rgba(0,0,0,.3); }
.sticker.lifted { transform: scale(1.02); box-shadow: 0 20px 44px rgba(0,0,0,.45); }
.sticker.leaving { opacity: 0; transform: scale(.8); }
.sticker.ghosted { pointer-events: none; border-color: rgba(142, 142, 147, .8); box-shadow: 0 8px 22px rgba(0,0,0,.2); opacity: .5; filter: grayscale(1); }
.sticker.ghosted span { background: #8e8e93; }
.capturing .sticker.ghosted { visibility: hidden; }
.status { font-size: 13px; background: #1c1c1e; color: #fff; border-radius: 10px; padding: 8px 12px; max-width: min(360px, calc(100vw - 32px)); box-shadow: 0 4px 16px rgba(0,0,0,.25); pointer-events: none; }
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
      <div class="stickers"></div>
      <svg class="jobs"></svg>
      <svg><g class="layer"></g></svg>
      <div class="pins"></div>
      <div class="stack"><div class="status" hidden></div></div>
    </div>`;
  document.documentElement.appendChild(host);

  const $ = <T extends Element>(selector: string) => shadow.querySelector(selector) as T;
  const root = $<HTMLDivElement>(".root");
  const layer = $<SVGGElement>(".layer");
  const stickersLayer = $<HTMLDivElement>(".stickers");
  const jobsSvg = $<SVGSVGElement>(".jobs");
  const pins = $<HTMLDivElement>(".pins");
  const status = $<HTMLDivElement>(".status");
  const stack = $<HTMLDivElement>(".stack");

  let drawing: { pointerId: number; points: Point[]; path: SVGPathElement; d: string; pressure: number; zoom: number } | null = null;
  let draft: DraftItem[] = [];
  let sending = false;
  let polling = false;
  let draftId = newId();
  let lastStrokeEnd = 0;
  let jobs: TrackedJob[] = loadJobs();

  const isOurs = (e: Event) => e.composedPath().includes(host);
  const toDoc = (e: PointerEvent): Point => ({
    x: e.pageX,
    y: e.pageY,
    pressure: e.pointerType === "pen" ? e.pressure : 0.5,
  });
  const draftStickers = () => draft.flatMap((item) => (item.kind === "ref" ? [item.sticker] : []));

  let statusTimer = 0;
  function showStatus(text: string, kind: "info" | "failed" = "info") {
    clearTimeout(statusTimer);
    status.textContent = text;
    status.className = `status ${kind}`;
    status.hidden = false;
    if (kind === "info") statusTimer = window.setTimeout(() => (status.hidden = true), 4000);
  }

  function fitToDocument() {
    const body = document.body;
    const width = String(Math.max(body.scrollWidth + body.offsetLeft, window.innerWidth));
    const height = String(Math.max(body.scrollHeight + body.offsetTop, window.innerHeight));
    for (const svg of shadow.querySelectorAll("svg")) {
      if (svg.getAttribute("width") !== width) svg.setAttribute("width", width);
      if (svg.getAttribute("height") !== height) svg.setAttribute("height", height);
    }
  }

  function onPointerDown(e: PointerEvent) {
    const tapped = tappedJob(e);
    if (tapped && e.pointerType === "pen") {
      e.preventDefault();
      e.stopPropagation();
      tapJob(tapped);
      return;
    }
    if (!e.isTrusted || drawing || sending || e.pointerType !== "pen") return;
    e.preventDefault();
    e.stopPropagation();
    fitToDocument();
    const path = strokePath();
    layer.append(path);
    const first = toDoc(e);
    const zoom = window.visualViewport?.scale ?? 1;
    drawing = { pointerId: e.pointerId, points: [first], path, d: `M${first.x.toFixed(1)} ${first.y.toFixed(1)}`, pressure: first.pressure, zoom };
    path.setAttribute("d", drawing.d);
    path.setAttribute("stroke-width", (widthFor(first.pressure) / zoom).toFixed(2));
  }

  function onPointerMove(e: PointerEvent) {
    if (!drawing || e.pointerId !== drawing.pointerId) return;
    e.preventDefault();
    e.stopPropagation();
    for (const ev of e.getCoalescedEvents?.() ?? [e]) {
      const p = toDoc(ev);
      drawing.points.push(p);
      drawing.d += `L${p.x.toFixed(1)} ${p.y.toFixed(1)}`;
      drawing.pressure += p.pressure;
    }
    drawing.path.setAttribute("d", drawing.d);
    drawing.path.setAttribute("stroke-width", (widthFor(drawing.pressure / drawing.points.length) / drawing.zoom).toFixed(2));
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
    for (const item of items) {
      if (item.kind === "stroke") item.path.remove();
      else item.sticker.el.remove();
    }
    draft = draft.filter((item) => !items.includes(item));
    draftId = newId();
    wake();
  }

  function undo() {
    const last = draft.at(-1);
    if (last && !sending) removeDraftItems([last]);
  }

  function reference({ refId, image, x, y, width, height }: ReferenceDetail) {
    if (sending) return;
    const el = document.createElement("div");
    el.className = "sticker";
    const img = document.createElement("img");
    img.src = image;
    el.append(img, document.createElement("span"));
    stickersLayer.append(el);
    const sticker: Sticker = { refId, el, box: { x: x + window.scrollX, y: y + window.scrollY, width, height } };
    placeSticker(sticker);
    makeMovable(sticker);
    addDraft({ kind: "ref", sticker });
    labelStickers();
    showStatus("Move it with a finger, pinch to resize, draw arrows with the Pencil. Drag it off the edge to remove it.");
  }

  function placeSticker({ el, box }: Sticker) {
    el.style.left = `${box.x}px`;
    el.style.top = `${box.y}px`;
    el.style.width = `${box.width}px`;
    el.style.height = `${box.height}px`;
  }

  function labelStickers() {
    draftStickers().forEach((sticker, i) => (sticker.el.querySelector("span")!.textContent = `REF ${i + 1}`));
  }

  function makeMovable(sticker: Sticker) {
    const touches = new Map<number, { x: number; y: number }>();
    let start: { box: Rect; center: { x: number; y: number }; spread: number } | null = null;

    const snapshot = () => {
      const pts = [...touches.values()];
      const center = { x: pts.reduce((a, p) => a + p.x, 0) / pts.length, y: pts.reduce((a, p) => a + p.y, 0) / pts.length };
      const spread = pts.length > 1 ? Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) : 0;
      start = { box: { ...sticker.box }, center, spread };
    };

    sticker.el.addEventListener("pointerdown", (e) => {
      if (e.pointerType === "pen" || sending) return;
      e.preventDefault();
      e.stopPropagation();
      sticker.el.setPointerCapture(e.pointerId);
      touches.set(e.pointerId, { x: e.pageX, y: e.pageY });
      sticker.el.classList.add("lifted");
      snapshot();
    });

    sticker.el.addEventListener("pointermove", (e) => {
      if (!touches.has(e.pointerId) || !start) return;
      e.preventDefault();
      touches.set(e.pointerId, { x: e.pageX, y: e.pageY });
      const pts = [...touches.values()];
      const center = { x: pts.reduce((a, p) => a + p.x, 0) / pts.length, y: pts.reduce((a, p) => a + p.y, 0) / pts.length };
      const spread = pts.length > 1 ? Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) : 0;
      const scale = start.spread > 0 && spread > 0 ? clamp(spread / start.spread, 80 / start.box.width, 1200 / start.box.width) : 1;
      const width = start.box.width * scale;
      const height = start.box.height * scale;
      const anchorX = (start.center.x - start.box.x) * scale;
      const anchorY = (start.center.y - start.box.y) * scale;
      sticker.box = { x: center.x - anchorX, y: center.y - anchorY, width, height };
      placeSticker(sticker);
    });

    const release = (e: PointerEvent) => {
      if (!touches.delete(e.pointerId)) return;
      if (touches.size > 0) return snapshot();
      start = null;
      sticker.el.classList.remove("lifted");
      const middle = sticker.box.x - window.scrollX + sticker.box.width / 2;
      if (middle < 0 || middle > window.innerWidth) dismiss(sticker);
    };
    sticker.el.addEventListener("pointerup", release);
    sticker.el.addEventListener("pointercancel", release);
  }

  function dismiss(sticker: Sticker) {
    const item = draft.find((i) => i.kind === "ref" && i.sticker === sticker);
    sticker.el.classList.add("leaving");
    window.setTimeout(() => {
      if (item) removeDraftItems([item]);
      labelStickers();
    }, 200);
  }

  function stickerTarget(sticker: Sticker, strokes: Stroke[]): Target | null {
    const inside = (p: Point) =>
      p.x >= sticker.box.x && p.x <= sticker.box.x + sticker.box.width && p.y >= sticker.box.y && p.y <= sticker.box.y + sticker.box.height;
    const arrow = strokes.find((stroke) => inside(stroke[0]) && !inside(stroke[stroke.length - 1]));
    if (!arrow) return null;
    const tip = arrow[arrow.length - 1];
    return targetFor(pickSection(elementsIn(host, { x: tip.x, y: tip.y, width: 1, height: 1 })));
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
      const stickers = items.flatMap((item) => (item.kind === "ref" ? [item.sticker] : []));
      const onSticker = (p: Point) =>
        stickers.some((s) => p.x >= s.box.x && p.x <= s.box.x + s.box.width && p.y >= s.box.y && p.y <= s.box.y + s.box.height);

      const shots: { captureId: string; scrollY: number; target: Target | null }[] = [];
      const stickerTargets = new Map<Sticker, Target | null>();
      const visible = visibleArea();
      const allVisible = items.every((item) => mostlyInside(visible, boxOf(item)));
      const groups = allVisible ? [items] : groupByScreen(items);
      const areas = allVisible ? [visible] : groups.map((group) => captureArea(boundsOfItems(group)));
      root.classList.add("capturing");
      await nextPaint();
      const { captureIds } = await call<{ captureIds: string[] }>(
        allVisible ? { type: "capture", mode: "visible" } : { type: "capture", mode: "areas", areas },
      ).finally(() => root.classList.remove("capturing"));
      groups.forEach((group, i) => {
        const groupStrokes = group.flatMap((item) => (item.kind === "stroke" ? [item.stroke] : []));
        const notes = groupStrokes.filter((stroke) => !onSticker(stroke[0]));
        for (const item of group) if (item.kind === "ref") stickerTargets.set(item.sticker, stickerTarget(item.sticker, strokes));
        shots.push({ captureId: captureIds[i], scrollY: areas[i].y, target: notes.length > 0 ? inkTarget(host, notes) : null });
      });
      const references = stickers.map((sticker) => ({ refId: sticker.refId, target: stickerTargets.get(sticker) ?? null }));

      showStatus("Sending…");
      const view = await call<JobView>({
        type: "send",
        clientId,
        url: location.href,
        viewport: { width: window.innerWidth, height: window.innerHeight },
        shots,
        references,
      });
      const regions = [...shots.map((shot) => shot.target), ...references.map((ref) => ref.target)].filter(
        (t): t is Target => t !== null,
      );
      const ghostStickers = await Promise.all(
        stickers.map(async (sticker, i) => ({
          image: await shrink(sticker.el.querySelector("img")!.src).catch(() => sticker.el.querySelector("img")!.src),
          box: sticker.box,
          label: `REF ${i + 1}`,
        })),
      );
      jobs.push({ id: view.id, path: location.pathname, regions, strokes, stickers: ghostStickers, view, finishedAt: null });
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
      if (!view) jobs = jobs.filter((j) => j !== job);
      else {
        job.view = view;
        if (view.state === "done" || view.state === "failed") job.finishedAt = Date.now();
      }
    });
    saveJobs(jobs);
    wake();
    schedulePoll();
  }

  type JobNodes = {
    group: SVGGElement;
    ghost: SVGGElement;
    boxes: HTMLDivElement[];
    stickers: HTMLDivElement[];
    pill: HTMLDivElement;
    flashUntil: number | null;
  };
  const jobNodes = new Map<string, JobNodes>();
  const elementsOf = (nodes: JobNodes) => [...nodes.boxes, ...nodes.stickers, nodes.pill];

  function tappedJob(e: Event) {
    const hit = e.composedPath().find((node) => node instanceof HTMLElement && node.dataset.job);
    return hit instanceof HTMLElement ? hit.dataset.job : undefined;
  }

  function tapJob(id: string) {
    const job = jobs.find((j) => j.id === id);
    if (!job) return;
    if (job.finishedAt !== null) return dismissJob(id);
    const anchor = job.regions[0] && findAnchor(job.regions[0]);
    anchor?.scrollIntoView({ block: "center", behavior: "smooth" });
  }

  function dismissJob(id: string) {
    const job = jobs.find((j) => j.id === id);
    if (!job || job.finishedAt === null) return;
    jobs = jobs.filter((j) => j !== job);
    saveJobs(jobs);
    const nodes = jobNodes.get(id);
    if (!nodes) return;
    jobNodes.delete(id);
    for (const el of elementsOf(nodes)) el.classList.add("leaving");
    nodes.group.remove();
    window.setTimeout(() => {
      for (const el of elementsOf(nodes)) el.remove();
    }, 350);
  }
  let frame = 0;

  function wake() {
    if (!frame) frame = requestAnimationFrame(paint);
  }

  function paint() {
    frame = 0;
    fitToDocument();

    const here = jobs.filter((job) => job.path === location.pathname);
    for (const [id, nodes] of jobNodes) {
      if (here.some((job) => job.id === id)) continue;
      nodes.group.remove();
      for (const el of elementsOf(nodes)) el.remove();
      jobNodes.delete(id);
    }
    for (const job of here) paintJob(job);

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
      jobsSvg.append(group);
      const boxes = job.regions.map(() => document.createElement("div"));
      const pill = document.createElement("div");
      pill.innerHTML = `<span class="icon"></span><span class="text"></span><span class="hint"></span>`;
      const stickers = job.stickers.map((ghosted) => {
        const el = document.createElement("div");
        el.className = "sticker ghosted";
        const img = document.createElement("img");
        img.src = ghosted.image;
        const label = document.createElement("span");
        label.textContent = ghosted.label;
        el.append(img, label);
        el.style.width = `${ghosted.box.width}px`;
        el.style.height = `${ghosted.box.height}px`;
        return el;
      });
      nodes = { group, ghost, boxes, stickers, pill, flashUntil: null };
      pill.dataset.job = job.id;
      pill.addEventListener("click", () => tapJob(job.id));
      pins.append(...boxes);
      stack.append(pill);
      stickersLayer.prepend(...stickers);
      jobNodes.set(job.id, nodes);
    }
    const { state, text } = job.view;
    const settled = state === "done" || state === "failed";
    if (settled && nodes.flashUntil === null) {
      nodes.flashUntil = Date.now() + 1500;
      window.setTimeout(wake, 1550);
    }
    const flashing = nodes.flashUntil !== null && Date.now() < nodes.flashUntil;

    const first = job.regions[0];
    const shift = first ? anchorShift(first) : { x: 0, y: 0 };
    const showGhost = !settled && shift !== null && (!first || !drifted(first));
    nodes.group.style.display = showGhost ? "" : "none";
    if (shift) nodes.ghost.setAttribute("transform", `translate(${shift.x} ${shift.y})`);
    nodes.stickers.forEach((el, i) => {
      el.style.display = showGhost ? "" : "none";
      if (!shift) return;
      const { box } = job.stickers[i];
      el.style.left = `${box.x + shift.x}px`;
      el.style.top = `${box.y + shift.y}px`;
    });
    nodes.boxes.forEach((box, i) => {
      const rect = (!settled || flashing) && locate(job.regions[i]);
      box.style.display = rect ? "" : "none";
      if (rect) placeBox(box, rect, settled ? `${state} flash` : state);
    });

    if (!nodes.pill.classList.contains(state)) nodes.pill.className = `pill ${state}`;
    const label = nodes.pill.querySelector(".text")!;
    if (label.textContent !== text) label.textContent = text;
    const hint = settled ? "Tap to dismiss" : first && findAnchor(first) ? "Tap to show" : "";
    const hintEl = nodes.pill.querySelector(".hint")!;
    if (hintEl.textContent !== hint) hintEl.textContent = hint;
  }

  const capture = { capture: true, passive: false } as const;
  window.addEventListener("pointerdown", onPointerDown, capture);
  window.addEventListener("pointermove", onPointerMove, capture);
  window.addEventListener("pointerup", onPointerUp, capture);
  window.addEventListener("pointercancel", onPointerUp, capture);
  window.addEventListener("click", swallowClick, capture);
  window.addEventListener("touchstart", blockStylusScroll, capture);
  window.addEventListener("touchmove", blockStylusScroll, capture);
  window.addEventListener("resize", wake);
  new MutationObserver(wake).observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true });
  new ResizeObserver(wake).observe(document.body);
  window.__pencil = { send: () => void send(), undo, reference };

  fitToDocument();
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

const MAX_SHOTS = 6;
const SCREEN_MARGIN = 48;

function boxOf(item: DraftItem): Rect {
  return item.kind === "stroke" ? bounds(item.stroke) : item.sticker.box;
}

function boundsOfItems(items: DraftItem[]): Rect {
  const boxes = items.map(boxOf);
  const x = Math.min(...boxes.map((b) => b.x));
  const y = Math.min(...boxes.map((b) => b.y));
  return {
    x,
    y,
    width: Math.max(...boxes.map((b) => b.x + b.width)) - x,
    height: Math.max(...boxes.map((b) => b.y + b.height)) - y,
  };
}

function groupByScreen(items: DraftItem[]): DraftItem[][] {
  const sorted = [...items].sort((a, b) => boxOf(a).y - boxOf(b).y);
  const groups: { top: number; items: DraftItem[] }[] = [];
  for (const item of sorted) {
    const box = boxOf(item);
    const current = groups.at(-1);
    const fits = current && box.y + box.height - current.top <= document.documentElement.clientHeight - SCREEN_MARGIN;
    if (current && (fits || groups.length === MAX_SHOTS)) current.items.push(item);
    else groups.push({ top: box.y, items: [item] });
  }
  return groups.map((group) => group.items);
}

function visibleArea(): Rect {
  const vv = window.visualViewport;
  if (!vv) return { x: window.scrollX, y: window.scrollY, width: window.innerWidth, height: window.innerHeight };
  return { x: vv.pageLeft, y: vv.pageTop, width: vv.width, height: vv.height };
}

function mostlyInside(outer: Rect, inner: Rect) {
  const w = Math.min(outer.x + outer.width, inner.x + inner.width) - Math.max(outer.x, inner.x);
  const h = Math.min(outer.y + outer.height, inner.y + inner.height) - Math.max(outer.y, inner.y);
  if (w <= 0 || h <= 0) return false;
  return (w * h) / Math.max(1, inner.width * inner.height) >= 0.85;
}

function captureArea(box: Rect): Rect {
  const width = document.documentElement.clientWidth;
  const height = document.documentElement.clientHeight;
  const pageHeight = Math.max(document.body.scrollHeight + document.body.offsetTop, height);
  const y = clamp(box.y + box.height / 2 - height / 2, 0, pageHeight - height);
  return { x: 0, y, width, height };
}

async function shrink(src: string, width = 360): Promise<string> {
  const img = new Image();
  img.src = src;
  await img.decode();
  const scale = Math.min(1, width / img.naturalWidth);
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(img.naturalWidth * scale);
  canvas.height = Math.round(img.naturalHeight * scale);
  canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", 0.7);
}

function nextPaint() {
  return new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
}

function loadJobs(): TrackedJob[] {
  try {
    const saved = JSON.parse(localStorage.getItem(JOBS_KEY) ?? "[]") as SavedJob[];
    if (!Array.isArray(saved)) return [];
    return saved.map((job) => ({ ...job, path: job.path ?? "/", stickers: job.stickers ?? [], view: { id: job.id, state: "waiting", text: "Checking…" }, finishedAt: null }));
  } catch {
    return [];
  }
}

function saveJobs(jobs: TrackedJob[]) {
  const saved: SavedJob[] = jobs.map(({ id, path, regions, strokes, stickers }) => ({ id, path, regions, strokes, stickers }));
  try {
    localStorage.setItem(JOBS_KEY, JSON.stringify(saved));
  } catch {}
}

function strokePath() {
  const path = document.createElementNS(SVG_NS, "path");
  path.setAttribute("class", "stroke");
  return path;
}

const widthFor = (pressure: number) => 1.5 + pressure * 4;

function drawPath(path: SVGPathElement, points: Point[]) {
  const avg = points.reduce((sum, p) => sum + p.pressure, 0) / points.length;
  path.setAttribute("d", points.map((p, i) => `${i === 0 ? "M" : "L"}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(""));
  path.setAttribute("stroke-width", widthFor(avg).toFixed(2));
}

function placeBox(el: HTMLDivElement, box: Rect, modifiers: string) {
  const pad = 8;
  const className = `box ${modifiers}`;
  if (el.className !== className) el.className = className;
  el.style.left = `${box.x - pad}px`;
  el.style.top = `${box.y - pad}px`;
  el.style.width = `${box.width + pad * 2}px`;
  el.style.height = `${box.height + pad * 2}px`;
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

const elementOf = new WeakMap<Target, Element>();

function findAnchor(t: Target): Element | null {
  const remembered = elementOf.get(t);
  if (remembered?.isConnected) return remembered;
  const found = query(t.selector);
  if (found) elementOf.set(t, found);
  return found;
}

function anchorShift(t: Target) {
  const el = findAnchor(t);
  if (!el) return null;
  const now = docRect(el);
  return { x: now.x - t.anchor.x, y: now.y - t.anchor.y };
}

function drifted(t: Target) {
  const el = findAnchor(t);
  if (!el) return true;
  const now = el.getBoundingClientRect();
  const tolerance = (size: number) => Math.max(24, size * 0.25);
  return Math.abs(now.height - t.anchor.height) > tolerance(t.anchor.height) || Math.abs(now.width - t.anchor.width) > tolerance(t.anchor.width);
}

function locate(t: Target): Rect | null {
  const el = findAnchor(t);
  if (!el) return null;
  if (sameRect(t.region, t.anchor)) return docRect(el);
  const shift = anchorShift(t)!;
  return { ...t.region, x: t.region.x + shift.x, y: t.region.y + shift.y };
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
  const target = { selector: selectorFor(el), label: labelFor(el), anchor, region: region ?? anchor };
  elementOf.set(target, el);
  return target;
}

function inkTarget(host: Element, strokes: Stroke[]): Target {
  const points = strokes.flat();
  const box = bounds(points);
  let best: { el: Element; score: number } | null = null;
  for (const el of elementsIn(host, box)) {
    const score = overlap(docRect(el), box);
    if (!best || score > best.score) best = { el, score };
  }
  if (!best) return targetFor(document.body, box);
  return best.score >= 0.3 ? targetFor(best.el) : targetFor(best.el, box);
}

function pickSection(innermostFirst: Element[]): Element {
  return (
    innermostFirst.find((el) => el.localName !== "main" && el.clientHeight >= 60 && el.clientWidth >= 120) ??
    innermostFirst[0] ??
    document.body
  );
}

function elementsIn(host: Element, area: Rect): Element[] {
  return [...document.body.querySelectorAll("*")]
    .filter((el) => !host.contains(el))
    .map((el) => ({ el, box: docRect(el) }))
    .filter(
      ({ box }) =>
        box.width > 0 &&
        box.height > 0 &&
        box.x < area.x + area.width &&
        box.x + box.width > area.x &&
        box.y < area.y + area.height &&
        box.y + box.height > area.y,
    )
    .sort((a, b) => a.box.width * a.box.height - b.box.width * b.box.height)
    .map(({ el }) => el);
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
