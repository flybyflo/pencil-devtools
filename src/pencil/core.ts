import { domToCanvas } from "modern-screenshot";
import type { AnnotationInput } from "./schema";
import type { Job } from "./store";

export type PencilOptions = { endpoint: string };

type Point = { x: number; y: number; pressure: number };

type State = {
  armed: boolean;
  drawing: { pointerId: number; points: Point[]; path: SVGPathElement } | null;
  strokes: Point[][];
  sending: boolean;
  lastStrokeEnd: number;
};

type TouchWithType = Touch & { touchType?: "stylus" | "direct" };

const SVG_NS = "http://www.w3.org/2000/svg";
const ARMED_KEY = "pencil-devtools:armed";
const JOB_KEY = "pencil-devtools:job";

const STYLE = `
:host { all: initial; }
* { box-sizing: border-box; font-family: -apple-system, system-ui, sans-serif; }
svg { position: fixed; inset: 0; width: 100vw; height: 100vh; pointer-events: none; z-index: 2147483646; overflow: visible; }
.stroke { fill: none; stroke: #ff3b30; stroke-linecap: round; stroke-linejoin: round; }
.dock { position: fixed; right: 16px; bottom: 16px; z-index: 2147483647; display: flex; flex-direction: column; align-items: flex-end; gap: 8px; }
.row { display: flex; gap: 8px; }
button { border: 0; border-radius: 999px; padding: 12px 18px; font-size: 15px; font-weight: 600; background: #1c1c1e; color: #fff; box-shadow: 0 4px 16px rgba(0,0,0,.25); }
button[hidden] { display: none; }
button.armed { background: #ff3b30; }
button.send { background: #0a84ff; }
button:disabled { opacity: .6; }
.status { font-size: 13px; background: #1c1c1e; color: #fff; border-radius: 10px; padding: 8px 12px; max-width: min(360px, calc(100vw - 32px)); box-shadow: 0 4px 16px rgba(0,0,0,.25); }
.status.done { background: #30d158; color: #000; }
.status.failed { background: #ff453a; }
.status[hidden] { display: none; }
`;

export function mountPencil({ endpoint }: PencilOptions): () => void {
  const inApp = "__PENCIL_APP__" in window;
  const host = document.createElement("pencil-devtools");
  const shadow = host.attachShadow({ mode: "open" });
  shadow.innerHTML = `
    <style>${STYLE}</style>
    <svg><g class="layer"></g></svg>
    <div class="dock">
      <div class="status" hidden></div>
      <div class="row">
        <button class="clear" hidden>Clear</button>
        <button class="send" hidden>Send</button>
        <button class="toggle"></button>
      </div>
    </div>`;
  document.body.appendChild(host);

  const $ = <T extends Element>(selector: string) => shadow.querySelector(selector) as T;
  const layer = $<SVGGElement>(".layer");
  const toggle = $<HTMLButtonElement>(".toggle");
  const clearButton = $<HTMLButtonElement>(".clear");
  const sendButton = $<HTMLButtonElement>(".send");
  const status = $<HTMLDivElement>(".status");

  const state: State = { armed: inApp || readStorage(ARMED_KEY) === "1", drawing: null, strokes: [], sending: false, lastStrokeEnd: 0 };

  const isOurs = (e: Event) => e.composedPath().includes(host);
  const toDoc = (e: PointerEvent): Point => ({
    x: e.clientX + window.scrollX,
    y: e.clientY + window.scrollY,
    pressure: e.pointerType === "pen" ? e.pressure : 0.5,
  });

  function render() {
    if (inApp) return;
    toggle.textContent = state.armed ? "✎ On" : "✎ Annotate";
    toggle.classList.toggle("armed", state.armed);
    const hasStrokes = state.strokes.length > 0;
    clearButton.hidden = !hasStrokes;
    sendButton.hidden = !hasStrokes;
    sendButton.disabled = state.sending;
    sendButton.textContent = state.sending ? "Sending…" : "Send";
  }

  function showStatus(text: string, kind: "info" | "done" | "failed" = "info") {
    status.textContent = text;
    status.className = `status ${kind}`;
    status.hidden = false;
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
    layer.append(path);
    state.drawing = { pointerId: e.pointerId, points: [toDoc(e)], path };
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
    state.strokes.push(d.points);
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

  function clear() {
    state.strokes = [];
    layer.replaceChildren();
    render();
  }

  function undo() {
    if (!state.strokes.pop()) return;
    layer.lastElementChild?.remove();
    render();
  }

  async function send() {
    if (state.sending) return;
    if (state.strokes.length === 0) {
      showStatus("Nothing drawn yet.");
      return;
    }
    state.sending = true;
    render();
    showStatus("Capturing page…");
    try {
      const payload: AnnotationInput = {
        url: location.href,
        viewport: { width: window.innerWidth, height: window.innerHeight },
        imagePng: await capture(host, state.strokes),
      };
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) throw new Error(`${res.status} ${await res.text()}`);
      const job = (await res.json()) as Job;
      clear();
      writeStorage(JOB_KEY, job.id);
      void poll(job.id);
    } catch (err) {
      showStatus(`Send failed: ${err instanceof Error ? err.message : String(err)}`, "failed");
    } finally {
      state.sending = false;
      render();
    }
  }

  let pollTimer = 0;
  async function poll(id: string) {
    const res = await fetch(`${endpoint}?id=${encodeURIComponent(id)}`).catch(() => null);
    if (!res?.ok) {
      writeStorage(JOB_KEY, "");
      return;
    }
    const job = (await res.json()) as Job;
    if (job.status === "queued") showStatus("Sent. Waiting for the agent to pick it up…");
    if (job.status === "claimed") showStatus("Agent is working on it…");
    if (job.status === "done") {
      writeStorage(JOB_KEY, "");
      showStatus(job.summary || "Done.", "done");
      pollTimer = window.setTimeout(() => (status.hidden = true), 10_000);
      return;
    }
    pollTimer = window.setTimeout(() => void poll(id), 2000);
  }

  const onSendEvent = () => void send();
  toggle.addEventListener("click", () => {
    state.armed = !state.armed;
    writeStorage(ARMED_KEY, state.armed ? "1" : "0");
    render();
  });
  clearButton.addEventListener("click", clear);
  sendButton.addEventListener("click", () => void send());

  const capture_ = { capture: true, passive: false } as const;
  window.addEventListener("pointerdown", onPointerDown, capture_);
  window.addEventListener("pointermove", onPointerMove, capture_);
  window.addEventListener("pointerup", onPointerUp, capture_);
  window.addEventListener("pointercancel", onPointerUp, capture_);
  window.addEventListener("click", swallowClick, capture_);
  window.addEventListener("touchstart", blockStylusScroll, capture_);
  window.addEventListener("touchmove", blockStylusScroll, capture_);
  window.addEventListener("scroll", syncScroll, { passive: true });
  window.addEventListener("pencil:send", onSendEvent);
  window.addEventListener("pencil:undo", undo);
  if (inApp) shadow.querySelector(".row")?.remove();

  syncScroll();
  render();
  const pendingJob = readStorage(JOB_KEY);
  if (pendingJob) void poll(pendingJob);

  return () => {
    window.removeEventListener("pointerdown", onPointerDown, capture_);
    window.removeEventListener("pointermove", onPointerMove, capture_);
    window.removeEventListener("pointerup", onPointerUp, capture_);
    window.removeEventListener("pointercancel", onPointerUp, capture_);
    window.removeEventListener("click", swallowClick, capture_);
    window.removeEventListener("touchstart", blockStylusScroll, capture_);
    window.removeEventListener("touchmove", blockStylusScroll, capture_);
    window.removeEventListener("scroll", syncScroll);
    window.removeEventListener("pencil:send", onSendEvent);
    window.removeEventListener("pencil:undo", undo);
    clearTimeout(pollTimer);
    host.remove();
  };
}

function strokeWidth(points: Point[]) {
  const avg = points.reduce((sum, p) => sum + p.pressure, 0) / points.length;
  return 1.5 + avg * 4;
}

function drawPath(path: SVGPathElement, points: Point[]) {
  path.setAttribute("d", points.map((p, i) => `${i === 0 ? "M" : "L"}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(""));
  path.setAttribute("stroke-width", strokeWidth(points).toFixed(2));
}

async function capture(host: Element, strokes: Point[][]): Promise<string> {
  const all = strokes.flat();
  const doc = document.documentElement;
  const top = Math.max(0, Math.min(window.scrollY, ...all.map((p) => p.y)) - 24);
  const bottom = Math.min(doc.scrollHeight, Math.max(window.scrollY + window.innerHeight, ...all.map((p) => p.y)) + 24);
  const left = Math.max(0, Math.min(window.scrollX, ...all.map((p) => p.x)) - 24);
  const right = Math.min(doc.scrollWidth, Math.max(window.scrollX + window.innerWidth, ...all.map((p) => p.x)) + 24);
  const scale = Math.min(2, window.devicePixelRatio);

  const page = await domToCanvas(doc, {
    scale,
    backgroundColor: getComputedStyle(document.body).backgroundColor || "#fff",
    filter: (node) => node !== host,
  });

  const out = document.createElement("canvas");
  out.width = Math.round((right - left) * scale);
  out.height = Math.round((bottom - top) * scale);
  const ctx = out.getContext("2d")!;
  ctx.drawImage(page, left * scale, top * scale, out.width, out.height, 0, 0, out.width, out.height);
  ctx.scale(scale, scale);
  ctx.translate(-left, -top);
  ctx.strokeStyle = "#ff3b30";
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  for (const points of strokes) {
    ctx.lineWidth = strokeWidth(points);
    ctx.beginPath();
    points.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.stroke();
  }
  return out.toDataURL("image/png");
}

function readStorage(key: string) {
  try {
    return localStorage.getItem(key) ?? "";
  } catch {
    return "";
  }
}

function writeStorage(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {}
}
