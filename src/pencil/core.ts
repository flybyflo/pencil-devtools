import { boundsOf, classifyStroke, findTargets } from "./inspect";
import type { AnnotationInput, Point, Stroke, Target } from "./schema";

export type PencilOptions = { endpoint: string };

type DraftStroke = Stroke & { targets: Target[] };

type State = {
  armed: boolean;
  drawing: { pointerId: number; pointerType: string; points: Point[]; path: SVGPathElement } | null;
  strokes: DraftStroke[];
  sending: boolean;
  lastStrokeEnd: number;
};

type TouchWithType = Touch & { touchType?: "stylus" | "direct" };

const SVG_NS = "http://www.w3.org/2000/svg";
const ARMED_KEY = "pencil-devtools:armed";

const STYLE = `
:host { all: initial; }
* { box-sizing: border-box; font-family: -apple-system, system-ui, sans-serif; }
svg { position: fixed; inset: 0; width: 100vw; height: 100vh; pointer-events: none; z-index: 2147483646; overflow: visible; }
.stroke { fill: none; stroke: #ff3b30; stroke-linecap: round; stroke-linejoin: round; }
.target { fill: rgba(10, 132, 255, 0.08); stroke: #0a84ff; stroke-width: 1.5; stroke-dasharray: 5 4; }
.label { font: 600 11px -apple-system, system-ui, sans-serif; fill: #fff; }
.label-bg { fill: #0a84ff; }
.dock { position: fixed; right: 16px; bottom: 16px; z-index: 2147483647; display: flex; flex-direction: column; align-items: flex-end; gap: 8px; pointer-events: none; }
.dock > * { pointer-events: auto; }
.toggle { border: 0; border-radius: 999px; padding: 12px 16px; font-size: 15px; font-weight: 600; background: #1c1c1e; color: #fff; box-shadow: 0 4px 16px rgba(0,0,0,.25); }
.toggle[aria-pressed="true"] { background: #ff3b30; }
.panel { width: min(360px, calc(100vw - 32px)); background: rgba(28,28,30,.96); color: #fff; border-radius: 16px; padding: 12px; box-shadow: 0 8px 32px rgba(0,0,0,.35); display: grid; gap: 10px; }
.panel[hidden] { display: none; }
.hint { font-size: 13px; color: #aeaeb2; line-height: 1.35; }
.targets { display: grid; gap: 4px; max-height: 160px; overflow: auto; }
.chip { font-size: 12px; background: #2c2c2e; border-radius: 8px; padding: 6px 8px; line-height: 1.3; }
.chip b { color: #64d2ff; font-weight: 600; }
textarea { width: 100%; min-height: 84px; resize: vertical; border-radius: 10px; border: 1px solid #3a3a3c; background: #000; color: #fff; padding: 10px; font-size: 16px; }
.row { display: flex; gap: 8px; }
.row button { flex: 1; border: 0; border-radius: 10px; padding: 10px; font-size: 15px; font-weight: 600; background: #3a3a3c; color: #fff; }
.row button.primary { background: #0a84ff; }
.row button:disabled { opacity: .5; }
.toast { font-size: 13px; background: #30d158; color: #000; border-radius: 10px; padding: 8px 12px; max-width: min(360px, calc(100vw - 32px)); }
.toast.error { background: #ff453a; color: #fff; }
.toast[hidden] { display: none; }
`;

export function mountPencil({ endpoint }: PencilOptions): () => void {
  const host = document.createElement("pencil-devtools");
  const shadow = host.attachShadow({ mode: "open" });
  shadow.innerHTML = `
    <style>${STYLE}</style>
    <svg><g class="layer"><g class="targets-layer"></g><g class="strokes-layer"></g></g></svg>
    <div class="dock">
      <div class="toast" hidden></div>
      <div class="panel" hidden>
        <div class="hint"></div>
        <div class="targets"></div>
        <textarea placeholder="What should change? (Scribble works here)"></textarea>
        <div class="row">
          <button data-action="undo">Undo</button>
          <button data-action="clear">Clear</button>
          <button data-action="send" class="primary">Send</button>
        </div>
      </div>
      <button class="toggle" aria-pressed="false"></button>
    </div>`;
  document.body.appendChild(host);

  const $ = <T extends Element>(selector: string) => shadow.querySelector(selector) as T;
  const layer = $<SVGGElement>(".layer");
  const strokesLayer = $<SVGGElement>(".strokes-layer");
  const targetsLayer = $<SVGGElement>(".targets-layer");
  const panel = $<HTMLDivElement>(".panel");
  const hint = $<HTMLDivElement>(".hint");
  const targetList = $<HTMLDivElement>(".targets");
  const note = $<HTMLTextAreaElement>("textarea");
  const toggle = $<HTMLButtonElement>(".toggle");
  const toast = $<HTMLDivElement>(".toast");
  const sendButton = $<HTMLButtonElement>('[data-action="send"]');

  const state: State = { armed: readArmed(), drawing: null, strokes: [], sending: false, lastStrokeEnd: 0 };

  const isOurs = (e: Event) => e.composedPath().includes(host);
  const toDoc = (e: PointerEvent): Point => ({
    x: e.clientX + window.scrollX,
    y: e.clientY + window.scrollY,
    pressure: e.pointerType === "pen" ? e.pressure : 0.5,
  });

  function render() {
    toggle.setAttribute("aria-pressed", String(state.armed));
    toggle.textContent = state.armed ? "✎ Annotating" : "✎ Annotate";
    panel.hidden = !state.armed;
    const targets = state.strokes.flatMap((s) => s.targets);
    hint.textContent =
      state.strokes.length === 0
        ? "Draw with Apple Pencil: circle elements, arrow to things, write on the page. Fingers still scroll and tap."
        : `${state.strokes.length} stroke${state.strokes.length === 1 ? "" : "s"}, ${targets.length} element${targets.length === 1 ? "" : "s"}`;
    targetList.replaceChildren(
      ...targets.map((t, i) => {
        const chip = document.createElement("div");
        chip.className = "chip";
        const name = document.createElement("b");
        name.textContent = `${i + 1} · ${t.components[0] ?? t.tag}`;
        chip.append(name, ` <${t.tag}> ${t.text.slice(0, 60)}`);
        return chip;
      }),
    );
    sendButton.disabled = state.sending || state.strokes.length === 0;
    sendButton.textContent = state.sending ? "Sending…" : "Send";
    renderTargets(targets);
  }

  function renderTargets(targets: Target[]) {
    targetsLayer.replaceChildren(
      ...targets.map((t, i) => {
        const g = document.createElementNS(SVG_NS, "g");
        const box = rectEl(t.rect, "target");
        const label = `${i + 1} ${t.components[0] ?? t.tag}`;
        const bg = rectEl({ x: t.rect.x, y: t.rect.y - 16, width: label.length * 6.5 + 8, height: 16 }, "label-bg");
        const text = document.createElementNS(SVG_NS, "text");
        text.setAttribute("x", String(t.rect.x + 4));
        text.setAttribute("y", String(t.rect.y - 4));
        text.setAttribute("class", "label");
        text.textContent = label;
        g.append(box, bg, text);
        return g;
      }),
    );
  }

  function syncScroll() {
    layer.setAttribute("transform", `translate(${-window.scrollX} ${-window.scrollY})`);
  }

  function onPointerDown(e: PointerEvent) {
    if (!state.armed || isOurs(e) || state.drawing) return;
    if (e.pointerType === "touch" || (e.pointerType === "mouse" && e.button !== 0)) return;
    e.preventDefault();
    e.stopPropagation();
    const path = document.createElementNS(SVG_NS, "path");
    path.setAttribute("class", "stroke");
    strokesLayer.append(path);
    state.drawing = { pointerId: e.pointerId, pointerType: e.pointerType, points: [toDoc(e)], path };
    drawPath(path, state.drawing.points);
  }

  function onPointerMove(e: PointerEvent) {
    const d = state.drawing;
    if (!d || e.pointerId !== d.pointerId) return;
    e.preventDefault();
    e.stopPropagation();
    for (const ev of e.getCoalescedEvents?.() ?? [e]) d.points.push(toDoc(ev));
    drawPath(d.path, d.points);
  }

  function onPointerUp(e: PointerEvent) {
    const d = state.drawing;
    if (!d || e.pointerId !== d.pointerId) return;
    e.preventDefault();
    e.stopPropagation();
    state.drawing = null;
    state.lastStrokeEnd = performance.now();
    if (e.type === "pointercancel") {
      d.path.remove();
      return;
    }
    const kind = classifyStroke(d.points);
    const index = state.strokes.length;
    state.strokes.push({
      kind,
      pointerType: d.pointerType,
      bounds: boundsOf(d.points),
      points: decimate(d.points),
      targets: findTargets({ kind, points: d.points }, index, host),
    });
    render();
  }

  function swallowClick(e: MouseEvent) {
    if (!state.armed || isOurs(e)) return;
    if (state.drawing || performance.now() - state.lastStrokeEnd < 400) {
      e.preventDefault();
      e.stopPropagation();
    }
  }

  function blockStylusScroll(e: TouchEvent) {
    if (!state.armed || isOurs(e)) return;
    if ([...e.changedTouches].some((t) => (t as TouchWithType).touchType === "stylus")) e.preventDefault();
  }

  function undo() {
    state.strokes.pop();
    strokesLayer.lastElementChild?.remove();
    render();
  }

  function clear() {
    state.strokes = [];
    strokesLayer.replaceChildren();
    note.value = "";
    render();
  }

  async function send() {
    if (state.strokes.length === 0 || state.sending) return;
    state.sending = true;
    render();
    const strokes: Stroke[] = state.strokes.map(({ kind, pointerType, bounds, points }) => ({ kind, pointerType, bounds, points }));
    const targets = state.strokes.flatMap((s) => s.targets);
    const payload: AnnotationInput = {
      url: location.href,
      title: document.title,
      note: note.value.trim(),
      viewport: {
        width: window.innerWidth,
        height: window.innerHeight,
        scrollX: window.scrollX,
        scrollY: window.scrollY,
        devicePixelRatio: window.devicePixelRatio,
      },
      userAgent: navigator.userAgent,
      strokes,
      targets,
      imagePng: renderPng(strokes, targets),
    };
    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) throw new Error(`${res.status} ${await res.text()}`);
      const { file } = (await res.json()) as { file: string };
      clear();
      showToast(`Saved ${file}`);
    } catch (err) {
      showToast(`Send failed: ${err instanceof Error ? err.message : String(err)}`, true);
    } finally {
      state.sending = false;
      render();
    }
  }

  let toastTimer = 0;
  function showToast(message: string, error = false) {
    toast.textContent = message;
    toast.classList.toggle("error", error);
    toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => (toast.hidden = true), 4000);
  }

  toggle.addEventListener("click", () => {
    state.armed = !state.armed;
    writeArmed(state.armed);
    render();
  });
  shadow.addEventListener("click", (e) => {
    const action = (e.target as HTMLElement).closest("[data-action]")?.getAttribute("data-action");
    if (action === "undo") undo();
    if (action === "clear") clear();
    if (action === "send") void send();
  });

  const capture = { capture: true, passive: false } as const;
  window.addEventListener("pointerdown", onPointerDown, capture);
  window.addEventListener("pointermove", onPointerMove, capture);
  window.addEventListener("pointerup", onPointerUp, capture);
  window.addEventListener("pointercancel", onPointerUp, capture);
  window.addEventListener("click", swallowClick, capture);
  window.addEventListener("touchstart", blockStylusScroll, capture);
  window.addEventListener("touchmove", blockStylusScroll, capture);
  window.addEventListener("scroll", syncScroll, { passive: true });
  window.addEventListener("resize", syncScroll, { passive: true });

  syncScroll();
  render();

  return () => {
    window.removeEventListener("pointerdown", onPointerDown, capture);
    window.removeEventListener("pointermove", onPointerMove, capture);
    window.removeEventListener("pointerup", onPointerUp, capture);
    window.removeEventListener("pointercancel", onPointerUp, capture);
    window.removeEventListener("click", swallowClick, capture);
    window.removeEventListener("touchstart", blockStylusScroll, capture);
    window.removeEventListener("touchmove", blockStylusScroll, capture);
    window.removeEventListener("scroll", syncScroll);
    window.removeEventListener("resize", syncScroll);
    clearTimeout(toastTimer);
    host.remove();
  };
}

function rectEl(r: { x: number; y: number; width: number; height: number }, className: string) {
  const el = document.createElementNS(SVG_NS, "rect");
  el.setAttribute("x", String(r.x));
  el.setAttribute("y", String(r.y));
  el.setAttribute("width", String(r.width));
  el.setAttribute("height", String(r.height));
  el.setAttribute("rx", "4");
  el.setAttribute("class", className);
  return el;
}

function strokeWidth(points: Point[]) {
  const avg = points.reduce((sum, p) => sum + p.pressure, 0) / points.length;
  return 1.5 + avg * 4;
}

function drawPath(path: SVGPathElement, points: Point[]) {
  path.setAttribute("d", points.map((p, i) => `${i === 0 ? "M" : "L"}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(""));
  path.setAttribute("stroke-width", strokeWidth(points).toFixed(2));
}

function decimate(points: Point[]): Point[] {
  const out: Point[] = [points[0]];
  for (const p of points.slice(1)) {
    const last = out[out.length - 1];
    if (Math.hypot(p.x - last.x, p.y - last.y) >= 2) out.push(p);
  }
  if (out.length > 1500) return out.filter((_, i) => i % Math.ceil(out.length / 1500) === 0);
  return out;
}

function renderPng(strokes: Stroke[], targets: Target[]): string {
  const rects = [...strokes.map((s) => s.bounds), ...targets.map((t) => t.rect)];
  const pad = 48;
  const minX = Math.max(0, Math.min(...rects.map((r) => r.x)) - pad);
  const minY = Math.max(0, Math.min(...rects.map((r) => r.y)) - pad);
  const maxX = Math.max(...rects.map((r) => r.x + r.width)) + pad;
  const maxY = Math.max(...rects.map((r) => r.y + r.height)) + pad;
  const scale = Math.min(2, 2400 / Math.max(maxX - minX, maxY - minY));
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil((maxX - minX) * scale);
  canvas.height = Math.ceil((maxY - minY) * scale);
  const ctx = canvas.getContext("2d")!;
  ctx.scale(scale, scale);
  ctx.translate(-minX, -minY);
  ctx.fillStyle = "#fff";
  ctx.fillRect(minX, minY, maxX - minX, maxY - minY);

  ctx.font = "600 12px -apple-system, system-ui, sans-serif";
  targets.forEach((t, i) => {
    ctx.fillStyle = "rgba(10,132,255,0.08)";
    ctx.strokeStyle = "#0a84ff";
    ctx.lineWidth = 1.5;
    ctx.setLineDash([5, 4]);
    ctx.fillRect(t.rect.x, t.rect.y, t.rect.width, t.rect.height);
    ctx.strokeRect(t.rect.x, t.rect.y, t.rect.width, t.rect.height);
    ctx.setLineDash([]);
    ctx.fillStyle = "#0a84ff";
    ctx.fillText(`${i + 1} ${t.components[0] ?? t.tag} <${t.tag}> ${t.text.slice(0, 40)}`, t.rect.x + 4, t.rect.y + 14);
  });

  ctx.strokeStyle = "#ff3b30";
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  for (const s of strokes) {
    ctx.lineWidth = strokeWidth(s.points);
    ctx.beginPath();
    s.points.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.stroke();
  }
  return canvas.toDataURL("image/png");
}

function readArmed() {
  try {
    return localStorage.getItem(ARMED_KEY) === "1";
  } catch {
    return false;
  }
}

function writeArmed(armed: boolean) {
  try {
    localStorage.setItem(ARMED_KEY, armed ? "1" : "0");
  } catch {}
}
