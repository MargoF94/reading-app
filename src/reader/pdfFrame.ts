// Runs inside pdf-frame.html: shows a PDF's pages one under another with PDF.js, and lets you
// write on them, and select their text to highlight it. It talks to the reader page (its parent)
// with the same messages as the EPUB frame, so the reader saves your place, reading time,
// progress and quotes the same way. Handwriting and highlights are kept by the reader (with your
// library); this frame draws them and sends what you write or select.
import { addPoint, INK_WIDTH, inkKey, packPoints, strokePath, touches, unpackPoints, type InkPoint } from '../lib/ink';
import {
  openPdf,
  pdfCfi,
  pdfFraction,
  pdfHighlight,
  pdfHighlightCfi,
  pdfOutline,
  pdfPlace,
  type PdfHeading,
  type PdfSpan,
  type PDFDocumentProxy,
} from '../lib/pdf';
import {
  markStyle,
  sentenceAt,
  THEME_COLORS,
  type FromFrame,
  type InkTool,
  type QuoteMark,
  type ReaderPrefs,
  type SearchHit,
  type StartPlace,
  type ToFrame,
} from '../lib/reader';
import type { HighlightColor, InkStroke } from '../lib/types';

const post = (m: FromFrame) => parent.postMessage(m, location.origin);

const scroller = document.getElementById('scroller') as HTMLDivElement;
const pagesEl = document.getElementById('pages') as HTMLDivElement;
const SVG = 'http://www.w3.org/2000/svg';

const GAP = 12; // between pages (px)
const PAD = 12; // above the first page and below the last
const SIDE = 8; // at least this either side of the pages
const FIT_MAX = 920; // widest a page is shown when it fits the width
const MIN_ZOOM = 0.5;
const MAX_ZOOM = 5;
// iPhones refuse to draw canvases bigger than this; past it, pages are drawn a little softer.
const MAX_SIDE = 4096;
const MAX_AREA = 12_000_000;

interface PageView {
  n: number; // counted from 1
  w: number; // size in PDF points (turned as the PDF shows it)
  h: number;
  el: HTMLDivElement;
  canvas: HTMLCanvasElement | null;
  drawnAt: number; // the page width the canvas was drawn for (0 = not drawn)
  svg: SVGSVGElement | null;
  strokes: InkStroke[];
  inkShown: boolean; // the svg shows `strokes`
  marks: HTMLDivElement | null; // search matches
  hls: HTMLDivElement | null; // highlights
  text: HTMLDivElement | null; // the page's words, invisible over its drawing, to select (near the screen only)
  textDivs: HTMLElement[]; // the words' pieces, one for each of its text's (PageText.items), in order
  textInfo: PageText | null;
  textLoading: boolean;
}

// The layers on a page, bottom to top: its drawing (the canvas, always first), highlights, search
// matches, handwriting, and its words to select. Each is added when first needed.
const LAYERS = ['hls', 'marks', 'ink', 'text'] as const;
function addLayer(p: PageView, el: Element, layer: (typeof LAYERS)[number]) {
  el.setAttribute('data-layer', layer);
  const rank = LAYERS.indexOf(layer);
  const above = [...p.el.children].find((c) => LAYERS.indexOf(c.getAttribute('data-layer') as (typeof LAYERS)[number]) > rank);
  p.el.insertBefore(el, above ?? null);
}

let pdf: PDFDocumentProxy | null = null;
let pages: PageView[] = [];
let zoom = 1;
let width = 0; // every page's width on screen now (px)
let outerWidth = 0;
let tops: number[] = [];
let heights: number[] = [];
let headings: (PdfHeading & { href: string })[] = [];
let bookmarks: string[] = [];
let tool: InkTool | null = null;
let shown = false; // opened at its first place: moves from now on are yours

// ---- layout ----

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const ratioOf = (p: PageView) => p.h / p.w;

function layout() {
  const fit = Math.max(120, Math.min(scroller.clientWidth - 2 * SIDE, FIT_MAX));
  width = Math.round(fit * zoom);
  outerWidth = Math.max(scroller.clientWidth, width + 2 * SIDE);
  const left = Math.round((outerWidth - width) / 2);
  let y = PAD;
  for (const p of pages) {
    const h = Math.max(1, Math.round(width * ratioOf(p)));
    tops[p.n - 1] = y;
    heights[p.n - 1] = h;
    const s = p.el.style;
    s.left = `${left}px`;
    s.top = `${y}px`;
    s.width = `${width}px`;
    s.height = `${h}px`;
    // The page's words (PDF.js's text layer) are sized by this: they follow the zoom by themselves.
    s.setProperty('--total-scale-factor', String(width / p.w));
    y += h + GAP;
  }
  pagesEl.style.width = `${outerWidth}px`;
  pagesEl.style.height = `${y - GAP + PAD}px`;
}

/** The page (index) at a height in the pages: the gap above a page counts as that page. */
function pageAt(y: number): number {
  let lo = 0;
  let hi = pages.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (tops[mid] - GAP <= y) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

/** A point in the pages, as a page and where on it (0–1 across and down; outside in the gaps). */
function placeAt(x: number, y: number) {
  const i = pageAt(y);
  return { i, u: (x - (outerWidth - width) / 2) / width, v: (y - tops[i]) / heights[i] };
}

/** Where you are: the page at the top of the screen and how far down it. */
function topPlace() {
  const i = pageAt(scroller.scrollTop);
  return { page: i + 1, within: clamp((scroller.scrollTop - tops[i]) / heights[i], 0, 0.99) };
}

// ---- moving ----

// Why the pages last moved: you scrolled or turned ("user"), went somewhere ("jump"), or the
// same place was laid out again ("anchor": opening, zooming, a new window size). Only your own
// moves are saved as your place.
let moveReason: '' | 'user' | 'jump' | 'anchor' = '';
let userInput = false; // a finger, pen, wheel or key is moving the pages
let settle: ReturnType<typeof setTimeout> | undefined;

function settled() {
  clearTimeout(settle);
  settle = setTimeout(() => {
    report();
    moveReason = '';
    userInput = false;
  }, 180);
}

function setScroll(top: number, left: number, reason: 'jump' | 'anchor', smooth = false) {
  moveReason = reason;
  if (smooth) scroller.scrollTo({ top, left, behavior: 'smooth' });
  else {
    scroller.scrollTop = top;
    scroller.scrollLeft = left;
  }
  settled();
  schedule();
}

function goToPage(page: number, within: number, reason: 'jump' | 'anchor', smooth = false) {
  const i = clamp(page, 1, pages.length) - 1;
  const top = within > 0 ? tops[i] + within * heights[i] : tops[i] - GAP / 2;
  setScroll(top, scroller.scrollLeft, reason, smooth);
}

/** A search match or a highlight: shown a third of the way down the screen, with the lines before it. */
function goToText(page: number, within: number, reason: 'jump' | 'anchor') {
  const i = page - 1;
  setScroll(tops[i] + within * heights[i] - scroller.clientHeight / 3, scroller.scrollLeft, reason);
}

/** Lays the pages out again (new size or zoom), keeping the same place on screen. */
function relayout(at = placeAt(scroller.scrollLeft + scroller.clientWidth / 2, scroller.scrollTop), f = { x: scroller.clientWidth / 2, y: 0 }) {
  layout();
  const x = (outerWidth - width) / 2 + at.u * width;
  const y = tops[at.i] + at.v * heights[at.i];
  setScroll(y - f.y, x - f.x, 'anchor');
}

function setZoom(z: number, at?: ReturnType<typeof placeAt>, f?: { x: number; y: number }) {
  const next = clamp(z, MIN_ZOOM, MAX_ZOOM);
  if (Math.abs(next - zoom) < 0.0005 && !at) return;
  zoom = next;
  relayout(at, f);
  post({ type: 'zoom', zoom });
}

function turn(dir: 1 | -1) {
  const { page, within } = topPlace();
  if (dir > 0) goToPage(page + 1, 0, 'jump', true);
  else goToPage(within > 0.02 ? page : page - 1, 0, 'jump', true);
}

scroller.addEventListener(
  'scroll',
  () => {
    if (userInput && moveReason !== 'jump') moveReason = 'user';
    schedule();
    settled();
  },
  { passive: true },
);

// ---- telling the reader where you are ----

function headingFor(page: number) {
  let found: (typeof headings)[number] | undefined;
  for (const h of headings) if (h.page <= page && (!found || h.page >= found.page)) found = h;
  return found;
}

function report() {
  if (!pages.length) return;
  const { page, within } = topPlace();
  const mid = pageAt(scroller.scrollTop + scroller.clientHeight / 2) + 1;
  const end = scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 4;
  const heading = headingFor(page);
  const bookmark = bookmarks.find((b) => pdfPlace({ cfi: b, fraction: 0 }, pages.length).page === mid);
  post({
    type: 'relocate',
    moved: shown && (moveReason === 'user' || moveReason === 'jump'),
    fraction: end ? 1 : pdfFraction(page, within, pages.length),
    cfi: pdfCfi(page, within),
    chapter: heading?.label,
    chapterHref: heading?.href,
    page: mid,
    pages: pages.length,
    pageCfi: pdfCfi(mid),
    excerpt: excerpts.get(mid),
    bookmark,
    end,
  });
  void excerptOf(mid);
}

// The start of a page's text, for bookmarks.
const excerpts = new Map<number, string>();
async function excerptOf(n: number) {
  if (excerpts.has(n) || !pdf) return;
  excerpts.set(n, '');
  const t = await pageText(n).catch(() => null);
  const text = t?.text.replace(/\s+/g, ' ').trim().slice(0, 120);
  if (text) excerpts.set(n, text);
}

// ---- drawing the pages ----

let queued = false;
function schedule() {
  if (queued) return;
  queued = true;
  requestAnimationFrame(() => {
    queued = false;
    void pump();
  });
}

function visibleRange(): [number, number] {
  return [pageAt(scroller.scrollTop), pageAt(scroller.scrollTop + scroller.clientHeight)];
}

let pumping = false;
async function pump() {
  if (pumping || !pdf) return;
  pumping = true;
  try {
    for (;;) {
      const [a, b] = visibleRange();
      // Pages far away give their memory back (iPhones have little for pictures).
      for (const p of pages) {
        if (p.canvas && (p.n - 1 < a - 3 || p.n - 1 > b + 3)) freeCanvas(p);
        if (p.text && (p.n - 1 < a - 4 || p.n - 1 > b + 4) && !holdsSelection(p)) freeText(p);
      }
      for (let i = Math.max(0, a - 2); i <= Math.min(pages.length - 1, b + 2); i++) {
        showInk(pages[i]);
        showMarks(pages[i]);
        void showHighlights(pages[i]);
        void showText(pages[i]);
      }
      // The pages on screen first, then the ones either side.
      const wanted: PageView[] = [];
      for (let i = a; i <= b; i++) wanted.push(pages[i]);
      if (a > 0) wanted.push(pages[a - 1]);
      if (b < pages.length - 1) wanted.push(pages[b + 1]);
      const next = wanted.find((p) => p.drawnAt !== width);
      if (!next) break;
      await drawPage(next);
    }
  } finally {
    pumping = false;
  }
}

async function drawPage(p: PageView) {
  const doc = pdf;
  if (!doc) return;
  const cssWidth = width;
  p.drawnAt = cssWidth; // not again at this size, even if it fails
  try {
    const page = await doc.getPage(p.n);
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    const scale = Math.min((cssWidth * dpr) / p.w, MAX_SIDE / p.w, MAX_SIDE / p.h, Math.sqrt(MAX_AREA / (p.w * p.h)));
    const viewport = page.getViewport({ scale });
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.floor(viewport.width));
    canvas.height = Math.max(1, Math.floor(viewport.height));
    await page.render({ canvas, viewport }).promise;
    if (doc !== pdf) return;
    if (p.canvas) freeEl(p.canvas);
    p.el.prepend(canvas);
    p.canvas = canvas;
  } catch (err) {
    console.error(err);
  }
}

function freeEl(c: HTMLCanvasElement) {
  c.width = 0;
  c.height = 0;
  c.remove();
}

function freeCanvas(p: PageView) {
  if (p.canvas) freeEl(p.canvas);
  p.canvas = null;
  p.drawnAt = 0;
}

// ---- handwriting ----

const pathCache = new WeakMap<InkStroke, string>();
const pointCache = new WeakMap<InkStroke, InkPoint[]>();
const pointsOf = (s: InkStroke) => {
  let pts = pointCache.get(s);
  if (!pts) pointCache.set(s, (pts = unpackPoints(s.points)));
  return pts;
};

function ensureSvg(p: PageView): SVGSVGElement {
  if (!p.svg) {
    const svg = document.createElementNS(SVG, 'svg');
    svg.setAttribute('preserveAspectRatio', 'none');
    addLayer(p, svg, 'ink');
    p.svg = svg;
  }
  p.svg.setAttribute('viewBox', `0 0 ${INK_WIDTH} ${INK_WIDTH * ratioOf(p)}`);
  return p.svg;
}

function pathEl(s: InkStroke, p: PageView): SVGPathElement {
  let d = pathCache.get(s);
  if (d === undefined) pathCache.set(s, (d = strokePath(s, pointsOf(s), ratioOf(p))));
  const path = document.createElementNS(SVG, 'path');
  path.setAttribute('d', d);
  path.setAttribute('fill', s.color);
  if (s.tool === 'marker') path.setAttribute('class', 'marker');
  return path;
}

function showInk(p: PageView) {
  if (p.inkShown) return;
  p.inkShown = true;
  if (!p.strokes.length && !p.svg) return;
  ensureSvg(p).replaceChildren(...p.strokes.map((s) => pathEl(s, p)));
}

// What you've written and erased, to undo and redo (this time the book is open).
interface Change {
  page: number;
  before: InkStroke[];
  after: InkStroke[];
}
const undoStack: Change[] = [];
const redoStack: Change[] = [];

function postHistory() {
  post({ type: 'ink-history', undo: undoStack.length > 0, redo: redoStack.length > 0 });
}

function setStrokes(p: PageView, strokes: InkStroke[]) {
  p.strokes = strokes;
  p.inkShown = false;
  showInk(p);
  post({ type: 'ink-page', page: p.n, strokes });
}

function commit(p: PageView, before: InkStroke[], after: InkStroke[]) {
  undoStack.push({ page: p.n, before, after });
  if (undoStack.length > 300) undoStack.shift();
  redoStack.length = 0;
  setStrokes(p, after);
  postHistory();
}

function undo() {
  const c = undoStack.pop();
  if (!c) return;
  redoStack.push(c);
  setStrokes(pages[c.page - 1], c.before);
  postHistory();
}

function redo() {
  const c = redoStack.pop();
  if (!c) return;
  undoStack.push(c);
  setStrokes(pages[c.page - 1], c.after);
  postHistory();
}

/** Handwriting saved for these pages, from this device or another. */
function receiveInk(list: { page: number; strokes: InkStroke[] }[]) {
  let dropped = false;
  for (const { page, strokes } of list) {
    const p = pages[page - 1];
    if (!p || inkKey(p.strokes) === inkKey(strokes)) continue;
    p.strokes = strokes;
    p.inkShown = false;
    // Changed on another device: undoing here mustn't bring back what it replaced.
    for (const stack of [undoStack, redoStack]) {
      const keep = stack.filter((c) => c.page !== page);
      if (keep.length !== stack.length) dropped = true;
      stack.splice(0, stack.length, ...keep);
    }
  }
  if (dropped) postHistory();
  schedule();
}

// ---- touches, pens and the mouse ----

interface Stroke {
  p: PageView;
  id: number;
  rect: DOMRect;
  points: InkPoint[];
  stroke: InkStroke;
  path: SVGPathElement;
  minStep: number;
}
interface Erase {
  p: PageView;
  id: number;
  rect: DOMRect;
  before: InkStroke[];
}
let drawing: Stroke | null = null;
let erasing: Erase | null = null;
let panning: { id: number; x: number; y: number } | null = null;
let tap: { id: number; x: number; y: number; t: number; selected: boolean } | null = null;
const touchIds = new Set<number>();
let penDown = false;
let penSeen = false; // a pen (Apple Pencil) has written here: fingers then move the page instead

function pageOf(e: PointerEvent): PageView | null {
  const el = (e.target as Element | null)?.closest?.<HTMLElement>('.page');
  return el ? (pages[Number(el.dataset.n) - 1] ?? null) : null;
}

function onPos(rect: DOMRect, e: PointerEvent): InkPoint {
  const pressure = e.pointerType === 'pen' ? clamp(e.pressure || 0.5, 0.05, 1) : 0.5;
  return [(e.clientX - rect.left) / rect.width, (e.clientY - rect.top) / rect.height, pressure];
}

const coalesced = (e: PointerEvent) => (e.getCoalescedEvents?.().length ? e.getCoalescedEvents() : [e]);

let drawQueued = false;
function drawLive() {
  if (drawQueued) return;
  drawQueued = true;
  requestAnimationFrame(() => {
    drawQueued = false;
    const d = drawing;
    if (d) d.path.setAttribute('d', strokePath(d.stroke, d.points, ratioOf(d.p)));
  });
}

function cancelStroke() {
  drawing?.path.remove();
  drawing = null;
  if (erasing) {
    erasing.p.strokes = erasing.before;
    erasing.p.inkShown = false;
    showInk(erasing.p);
    erasing = null;
  }
}

function finishStroke() {
  const d = drawing;
  drawing = null;
  if (!d) return;
  const stroke: InkStroke = { ...d.stroke, points: packPoints(d.points) };
  pointCache.set(stroke, d.points);
  commit(d.p, d.p.strokes, [...d.p.strokes, stroke]);
}

function eraseAt(e: PointerEvent) {
  const er = erasing;
  if (!er) return;
  const [x, y] = onPos(er.rect, e);
  const radius = 11 / er.rect.width;
  const keep = er.p.strokes.filter((s) => !touches(s, pointsOf(s), x, y, radius, ratioOf(er.p)));
  if (keep.length === er.p.strokes.length) return;
  er.p.strokes = keep;
  er.p.inkShown = false;
  showInk(er.p);
}

function finishErase() {
  const er = erasing;
  erasing = null;
  if (!er) return;
  const after = er.p.strokes;
  if (after.length === er.before.length) return;
  er.p.strokes = er.before;
  commit(er.p, er.before, after);
}

pagesEl.addEventListener('pointerdown', (e) => {
  userInput = true;
  if (e.pointerType === 'touch') touchIds.add(e.pointerId);
  if (!tool) {
    // Reading: a tap shows or hides the reader's controls (or opens a highlight).
    tap =
      touchIds.size > 1 || (e.pointerType === 'mouse' && e.button !== 0)
        ? null
        : { id: e.pointerId, x: e.clientX, y: e.clientY, t: Date.now(), selected: hadSelection || !document.getSelection()?.isCollapsed };
    return;
  }
  if (e.pointerType === 'pen') {
    penSeen = true;
    penDown = true;
    panning = null;
  }
  if (e.pointerType === 'touch') {
    // Two fingers zoom and move the pages (see the touch events below).
    if (touchIds.size > 1) return cancelStroke();
    if (penDown) return; // a hand resting on the screen while writing with a pen
    if (penSeen) {
      panning = { id: e.pointerId, x: e.clientX, y: e.clientY };
      return;
    }
  }
  if ((e.pointerType === 'mouse' && e.button !== 0) || drawing || erasing) return;
  const p = pageOf(e);
  if (!p) return;
  e.preventDefault();
  pagesEl.setPointerCapture?.(e.pointerId);
  const rect = p.el.getBoundingClientRect();
  if (tool.tool === 'eraser') {
    erasing = { p, id: e.pointerId, rect, before: p.strokes };
    eraseAt(e);
    return;
  }
  const stroke: InkStroke = {
    tool: tool.tool,
    color: tool.color,
    size: tool.size,
    points: '',
    ...(e.pointerType === 'pen' ? { pressure: true } : {}),
  };
  const path = pathEl({ ...stroke }, p);
  ensureSvg(p).append(path);
  drawing = { p, id: e.pointerId, rect, points: [onPos(rect, e)], stroke, path, minStep: 0.9 / rect.width };
  drawLive();
});

pagesEl.addEventListener('pointermove', (e) => {
  if (tap && e.pointerId === tap.id && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) > 10) tap = null;
  if (panning && e.pointerId === panning.id) {
    scroller.scrollLeft -= e.clientX - panning.x;
    scroller.scrollTop -= e.clientY - panning.y;
    panning.x = e.clientX;
    panning.y = e.clientY;
    return;
  }
  if (drawing && e.pointerId === drawing.id) {
    const d = drawing;
    let added = false;
    for (const ce of coalesced(e)) added = addPoint(d.points, onPos(d.rect, ce), d.minStep) || added;
    if (added) drawLive();
  } else if (erasing && e.pointerId === erasing.id) for (const ce of coalesced(e)) eraseAt(ce);
});

function pointerEnd(e: PointerEvent) {
  touchIds.delete(e.pointerId);
  if (e.pointerType === 'pen') penDown = false;
  if (panning?.id === e.pointerId) panning = null;
  if (drawing?.id === e.pointerId) {
    if (e.type === 'pointercancel') cancelStroke();
    else finishStroke();
  }
  if (erasing?.id === e.pointerId) {
    if (e.type === 'pointercancel') cancelStroke();
    else finishErase();
  }
  if (tap?.id === e.pointerId) {
    if (e.type === 'pointerup' && !tool && Date.now() - tap.t < 450) tapped(e, tap.selected);
    tap = null;
  }
}
pagesEl.addEventListener('pointerup', pointerEnd);
pagesEl.addEventListener('pointercancel', pointerEnd);
pagesEl.addEventListener('lostpointercapture', (e) => {
  if (drawing?.id === e.pointerId) finishStroke();
  if (erasing?.id === e.pointerId) finishErase();
});

// Two fingers: zoom (pinch) and move the pages. While the fingers move, the pages are only
// stretched; when they lift, they're laid out and drawn again at the new size.
let pinch: {
  d0: number;
  f0: { x: number; y: number };
  f: { x: number; y: number };
  s: number;
  at: ReturnType<typeof placeAt>;
} | null = null;

function midpoint(t: TouchList) {
  const r = scroller.getBoundingClientRect();
  return { x: (t[0].clientX + t[1].clientX) / 2 - r.left, y: (t[0].clientY + t[1].clientY) / 2 - r.top };
}
const spread = (t: TouchList) => Math.max(1, Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY));

scroller.addEventListener(
  'touchstart',
  (e) => {
    userInput = true;
    if (e.touches.length !== 2 || !pages.length || pinch) return;
    cancelStroke();
    panning = null;
    tap = null;
    const f0 = midpoint(e.touches);
    const c = { x: scroller.scrollLeft + f0.x, y: scroller.scrollTop + f0.y };
    pinch = { d0: spread(e.touches), f0, f: f0, s: 1, at: placeAt(c.x, c.y) };
    pagesEl.style.transformOrigin = `${c.x}px ${c.y}px`;
    pagesEl.style.willChange = 'transform';
  },
  { passive: false },
);

scroller.addEventListener(
  'touchmove',
  (e) => {
    if (!pinch) return;
    if (e.cancelable) e.preventDefault();
    if (e.touches.length < 2) return;
    pinch.s = clamp((zoom * spread(e.touches)) / pinch.d0, MIN_ZOOM, MAX_ZOOM) / zoom;
    pinch.f = midpoint(e.touches);
    pagesEl.style.transform = `translate(${pinch.f.x - pinch.f0.x}px, ${pinch.f.y - pinch.f0.y}px) scale(${pinch.s})`;
  },
  { passive: false },
);

function touchEnd(e: TouchEvent) {
  if (!pinch || e.touches.length >= 2) return;
  const { s, f, at } = pinch;
  pinch = null;
  pagesEl.style.transform = '';
  pagesEl.style.willChange = '';
  setZoom(zoom * s, at, f);
}
scroller.addEventListener('touchend', touchEnd);
scroller.addEventListener('touchcancel', touchEnd);

// Pinching on a trackpad (or Ctrl + the wheel) zooms where the pointer is.
scroller.addEventListener(
  'wheel',
  (e) => {
    userInput = true;
    if (!e.ctrlKey || !pages.length) return;
    e.preventDefault();
    const r = scroller.getBoundingClientRect();
    const f = { x: e.clientX - r.left, y: e.clientY - r.top };
    setZoom(zoom * Math.exp(-e.deltaY * 0.01), placeAt(scroller.scrollLeft + f.x, scroller.scrollTop + f.y), f);
  },
  { passive: false },
);

// Safari on a Mac pinches with its own gesture events.
interface GestureEvent extends UIEvent {
  scale: number;
  clientX: number;
  clientY: number;
}
let gesture: { z0: number; at: ReturnType<typeof placeAt>; f: { x: number; y: number } } | null = null;
addEventListener('gesturestart', (ev) => {
  const e = ev as GestureEvent;
  e.preventDefault();
  if (touchIds.size || pinch || !pages.length) return;
  const r = scroller.getBoundingClientRect();
  const f = { x: e.clientX - r.left, y: e.clientY - r.top };
  gesture = { z0: zoom, at: placeAt(scroller.scrollLeft + f.x, scroller.scrollTop + f.y), f };
});
addEventListener('gesturechange', (ev) => {
  const e = ev as GestureEvent;
  e.preventDefault();
  if (gesture) setZoom(gesture.z0 * e.scale, gesture.at, gesture.f);
});
addEventListener('gestureend', (e) => {
  e.preventDefault();
  gesture = null;
});

addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    post({ type: 'key', key: 'Escape' });
    e.preventDefault();
    return;
  }
  if (tool && (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
    if (e.shiftKey) redo();
    else undo();
    e.preventDefault();
    return;
  }
  if (!pages.length) return;
  const h = scroller.clientHeight;
  userInput = true;
  switch (e.key) {
    case 'ArrowDown':
      scroller.scrollBy({ top: 60 });
      break;
    case 'ArrowUp':
      scroller.scrollBy({ top: -60 });
      break;
    case 'PageDown':
    case ' ':
      scroller.scrollBy({ top: e.shiftKey ? -h * 0.9 : h * 0.9, behavior: 'smooth' });
      break;
    case 'PageUp':
      scroller.scrollBy({ top: -h * 0.9, behavior: 'smooth' });
      break;
    case 'ArrowRight':
      turn(1);
      break;
    case 'ArrowLeft':
      turn(-1);
      break;
    case 'Home':
      goToPage(1, 0, 'jump');
      break;
    case 'End':
      setScroll(scroller.scrollHeight, scroller.scrollLeft, 'jump');
      break;
    default:
      userInput = false;
      return;
  }
  e.preventDefault();
});

// ---- search ----

type TextContent = Awaited<ReturnType<Awaited<ReturnType<PDFDocumentProxy['getPage']>>['getTextContent']>>;
interface PageText {
  text: string;
  items: { start: number; end: number; str: string; font: string; transform: number[]; width: number; height: number }[];
  vp: { width: number; height: number; convertToViewportPoint: (x: number, y: number) => number[] };
  /** As PDF.js gave it: the page's words to select are laid out from it, piece for piece. */
  content: TextContent;
}
const texts = new Map<number, Promise<PageText>>();

function pageText(n: number): Promise<PageText> {
  let t = texts.get(n);
  if (!t) {
    const doc = pdf!;
    t = (async () => {
      const page = await doc.getPage(n);
      const content = await page.getTextContent();
      let text = '';
      const items: PageText['items'] = [];
      for (const it of content.items) {
        if (!('str' in it)) continue;
        const start = text.length;
        text += it.str;
        const font = content.styles[it.fontName]?.fontFamily || 'sans-serif';
        items.push({ start, end: text.length, str: it.str, font, transform: it.transform, width: it.width, height: it.height });
        if (it.hasEOL) text += '\n';
      }
      return { text, items, vp: page.getViewport({ scale: 1 }), content };
    })();
    texts.set(n, t);
  }
  return t;
}

/** The text without spaces or line breaks, lower case, with where each character came from. */
function compact(text: string) {
  let out = '';
  const at: number[] = [];
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (/\s/.test(ch)) continue;
    const low = ch.toLowerCase();
    out += low.length === 1 ? low : ch;
    at.push(i);
  }
  return { out, at };
}

// How far along a piece of text a character is, measured in a font like the PDF's (letters
// differ in width, so counting them puts a highlight off by a letter or two on a long line).
const measurer = document.createElement('canvas').getContext('2d');
function along(str: string, font: string, i: number): number {
  if (!measurer || i <= 0) return i <= 0 ? 0 : 1;
  if (i >= str.length) return 1;
  measurer.font = `100px ${font}`;
  const whole = measurer.measureText(str).width;
  return whole > 0 ? measurer.measureText(str.slice(0, i)).width / whole : i / str.length;
}

/** Boxes on the page (0–1 across and down) around characters start–end of its text. */
function boxes(t: PageText, start: number, end: number) {
  const out: { x: number; y: number; w: number; h: number }[] = [];
  for (const it of t.items) {
    if (it.end <= start || it.start >= end || it.end === it.start) continue;
    const a = along(it.str, it.font, Math.max(start, it.start) - it.start);
    const b = along(it.str, it.font, Math.min(end, it.end) - it.start);
    const [, , , , e, f] = it.transform;
    const h = it.height || Math.hypot(it.transform[2], it.transform[3]);
    const p1 = t.vp.convertToViewportPoint(e + it.width * a, f - h * 0.22);
    const p2 = t.vp.convertToViewportPoint(e + it.width * b, f + h * 0.9);
    const x = Math.min(p1[0], p2[0]) / t.vp.width;
    const y = Math.min(p1[1], p2[1]) / t.vp.height;
    out.push({ x, y, w: Math.abs(p2[0] - p1[0]) / t.vp.width, h: Math.abs(p2[1] - p1[1]) / t.vp.height });
  }
  return out;
}

type Box = { x: number; y: number; w: number; h: number };
const found = new Map<number, Box[]>(); // matches on each page
const hitBoxes = new Map<number, { page: number; boxes: Box[] }>(); // each match, by its number
let chosen: { page: number; boxes: Box[] } | null = null; // the match you went to
let searchRun = 0;

async function search(query: string) {
  clearMarks();
  hitBoxes.clear();
  chosen = null;
  const run = ++searchRun;
  const q = compact(query).out;
  let total = 0;
  if (q && pdf) {
    try {
      for (let n = 1; n <= pages.length && total < 200; n++) {
        const t = await pageText(n);
        if (run !== searchRun) return;
        const c = compact(t.text);
        const hits: SearchHit[] = [];
        for (let i = c.out.indexOf(q); i >= 0 && total + hits.length < 200; i = c.out.indexOf(q, i + q.length)) {
          const start = c.at[i];
          const end = c.at[i + q.length - 1] + 1;
          const bx = boxes(t, start, end);
          if (bx.length) found.set(n, [...(found.get(n) ?? []), ...bx]);
          const k = total + hits.length;
          hitBoxes.set(k, { page: n, boxes: bx });
          const within = bx.length ? clamp(bx[0].y, 0, 0.99) : 0;
          const heading = headingFor(n);
          hits.push({
            cfi: `${pdfCfi(n, within)}#s${k}`,
            chapter: heading ? `${heading.label} · p. ${n}` : `Page ${n}`,
            pre: t.text.slice(Math.max(0, start - 40), start).replace(/\s+/g, ' ').trimStart(),
            match: t.text.slice(start, end).replace(/\s+/g, ' '),
            post: t.text.slice(end, end + 40).replace(/\s+/g, ' ').trimEnd(),
          });
        }
        if (hits.length) {
          total += hits.length;
          post({ type: 'search-hits', hits });
          const p = pages[n - 1];
          p.marks?.remove();
          p.marks = null;
          schedule();
        }
      }
    } catch (err) {
      console.error(err);
    }
  }
  if (run === searchRun) post({ type: 'search-done', total });
}

function showMarks(p: PageView) {
  const bx = found.get(p.n);
  if (!bx || p.marks) return;
  const marks = document.createElement('div');
  marks.className = 'marks';
  for (const b of bx) {
    const s = document.createElement('span');
    s.style.left = `${b.x * 100}%`;
    s.style.top = `${b.y * 100}%`;
    s.style.width = `${b.w * 100}%`;
    s.style.height = `${b.h * 100}%`;
    marks.append(s);
  }
  addLayer(p, marks, 'marks');
  p.marks = marks;
}

function clearMarks() {
  found.clear();
  for (const p of pages) {
    p.marks?.remove();
    p.marks = null;
  }
}

// ---- selecting text ----
//
// Each page near the screen has its words laid over its drawing, invisible, where the PDF draws
// them (PDF.js's text layer), so they can be selected like a web page's: to highlight, save as
// a quote or look up. Scanned pages (pictures of text) have no words to select.

const textLayers = new Map<HTMLDivElement, HTMLDivElement>(); // each page's words → its end marker
const textless = new Set<number>(); // pages with no words (scans), or whose words couldn't be laid out

async function showText(p: PageView) {
  if (p.text || p.textLoading || textless.has(p.n) || !pdf) return;
  const doc = pdf;
  p.textLoading = true;
  try {
    const [t, page, { TextLayer }] = await Promise.all([pageText(p.n), doc.getPage(p.n), import('pdfjs-dist')]);
    if (doc !== pdf || p.text) return;
    p.textInfo = t;
    if (!t.text.trim()) {
      textless.add(p.n);
      return;
    }
    const div = document.createElement('div');
    div.className = 'textLayer';
    const viewport = page.getViewport({ scale: 1 });
    const layer = new TextLayer({ textContentSource: t.content, container: div, viewport });
    await layer.render();
    if (doc !== pdf || p.text) return;
    // Sized by the page's scale (set on the page as it's laid out): the zoom needs nothing more.
    const dims = viewport.rawDims as { pageWidth: number; pageHeight: number };
    div.style.width = `calc(var(--total-scale-factor) * ${dims.pageWidth}px)`;
    div.style.height = `calc(var(--total-scale-factor) * ${dims.pageHeight}px)`;
    const end = document.createElement('div');
    end.className = 'endOfContent';
    div.append(end);
    div.addEventListener('mousedown', () => div.classList.add('selecting'));
    textLayers.set(div, end);
    p.text = div;
    p.textDivs = layer.textDivs;
    addLayer(p, div, 'text');
  } catch (err) {
    if (doc === pdf) textless.add(p.n);
    console.error(err);
  } finally {
    p.textLoading = false;
  }
}

function freeText(p: PageView) {
  if (!p.text) return;
  textLayers.delete(p.text);
  p.text.remove();
  p.text = null;
  p.textDivs = [];
}

function holdsSelection(p: PageView): boolean {
  const sel = document.getSelection();
  return !!p.text && !!sel && sel.rangeCount > 0 && !sel.isCollapsed && sel.getRangeAt(0).intersectsNode(p.text);
}

// Between words and lines there's nothing to select: when the pointer goes there, the selection
// would jump to the end of the page. A marker after the text, moved next to where the selection
// is changing, keeps it steady (as PDF.js's own viewer does; newer Chromes don't need it).
let pressing = false;
let prevRange: Range | null = null;
const steadyByItself = (() => {
  const v = /\bChrome\/(\d+)\b/.exec(navigator.userAgent)?.[1];
  return 'MozAppearance' in document.documentElement.style || (!!v && Number(v) >= 148);
})();

function resetEnd(end: HTMLDivElement, layer: HTMLDivElement) {
  layer.append(end);
  end.style.width = '';
  end.style.height = '';
  end.style.userSelect = '';
  layer.classList.remove('selecting');
}
document.addEventListener('pointerdown', () => (pressing = true));
document.addEventListener('pointerup', () => {
  pressing = false;
  textLayers.forEach(resetEnd);
});
addEventListener('blur', () => {
  pressing = false;
  textLayers.forEach(resetEnd);
});
document.addEventListener('keyup', () => {
  if (!pressing) textLayers.forEach(resetEnd);
});

function steadySelection() {
  const sel = document.getSelection();
  if (!sel?.rangeCount) {
    textLayers.forEach(resetEnd);
    prevRange = null;
    return;
  }
  const range = sel.getRangeAt(0);
  for (const [layer, end] of textLayers) {
    if ((!range.collapsed || pressing) && range.intersectsNode(layer)) layer.classList.add('selecting');
    else resetEnd(end, layer);
  }
  if (steadyByItself) return;
  const modifyStart =
    !!prevRange &&
    (range.compareBoundaryPoints(Range.END_TO_END, prevRange) === 0 || range.compareBoundaryPoints(Range.START_TO_END, prevRange) === 0);
  let anchor: Node | null = modifyStart ? range.startContainer : range.endContainer;
  if (anchor.nodeType === Node.TEXT_NODE) anchor = anchor.parentNode;
  if (!modifyStart && range.endOffset === 0) {
    do {
      while (anchor && !anchor.previousSibling) anchor = anchor.parentNode;
      anchor = anchor?.previousSibling ?? null;
    } while (anchor && !anchor.childNodes.length);
  }
  const layer = anchor?.parentElement?.closest<HTMLDivElement>('.textLayer');
  const end = layer ? textLayers.get(layer) : undefined;
  if (anchor && layer && end && anchor.parentElement) {
    end.style.width = layer.style.width;
    end.style.height = layer.style.height;
    end.style.userSelect = 'text';
    anchor.parentElement.insertBefore(end, modifyStart ? anchor : anchor.nextSibling);
  }
  prevRange = range.cloneRange();
}

/** What's selected: the text it covers on each page, in the pages' own text (PageText). */
function selectedSpans(): PdfSpan[] {
  const sel = document.getSelection();
  if (!sel?.rangeCount || sel.isCollapsed) return [];
  const range = sel.getRangeAt(0);
  const out: PdfSpan[] = [];
  for (const p of pages) {
    const t = p.textInfo;
    if (!p.text || !t || !range.intersectsNode(p.text)) continue;
    let a = Infinity;
    let b = -1;
    p.textDivs.forEach((div, i) => {
      const node = div.firstChild;
      const item = t.items[i];
      if (!node || !item || !div.isConnected || !range.intersectsNode(div)) return;
      const len = item.str.length;
      const s = range.startContainer === node ? range.startOffset : range.startContainer === div && range.startOffset ? len : 0;
      const e = range.endContainer === node ? range.endOffset : range.endContainer === div && !range.endOffset ? 0 : len;
      if (e <= s) return;
      a = Math.min(a, item.start + s);
      b = Math.max(b, item.start + Math.min(e, len));
    });
    if (b > a) out.push({ page: p.n, a, b });
  }
  return out;
}

// A word broken across two lines ("won-" "derful") is joined in quotes. Same length, so places
// in the text stay where they were.
const unbreak = (text: string) => text.replace(/(\p{L})[-\u2010\u00ad]\n(\p{Ll})/gu, '$1\u200b\u200b$2');
const tidy = (text: string) => text.replace(/\u200b/g, '').replace(/\s+/g, ' ').trim();

let selectionTimer: ReturnType<typeof setTimeout> | undefined;
let hadSelection = false;

/** Tells the reader what's selected, with its place (a highlight's), page and sentence. */
function reportSelection() {
  const spans = selectedSpans();
  const text = tidy(spans.map((s) => unbreak(pages[s.page - 1].textInfo!.text).slice(s.a, s.b)).join('\n'));
  if (!text) {
    if (hadSelection) post({ type: 'selection', text: '' });
    hadSelection = false;
    return;
  }
  hadSelection = true;
  const first = spans[0];
  const t = pages[first.page - 1].textInfo!;
  const bx = boxes(t, first.a, first.b);
  const heading = headingFor(first.page);
  post({
    type: 'selection',
    text: text.slice(0, 5000),
    cfi: pdfHighlightCfi(spans, bx.length ? clamp(bx[0].y, 0, 0.99) : 0),
    sentence: tidy(sentenceAt(unbreak(t.text), first.a, first.b)),
    location: [heading?.label, `p. ${first.page}`].filter(Boolean).join(' · '),
  });
}

document.addEventListener('selectionchange', () => {
  steadySelection();
  clearTimeout(selectionTimer);
  selectionTimer = setTimeout(reportSelection, 250);
});

/** A tap on the pages: opens a highlight, or shows or hides the reader's controls. */
function tapped(e: PointerEvent, selected: boolean) {
  // One that selects (a double click) does nothing more; nor does one that only clears a selection.
  if (!document.getSelection()?.isCollapsed) return;
  if (selected) {
    if (hadSelection) {
      hadSelection = false;
      clearTimeout(selectionTimer);
      post({ type: 'selection', text: '' });
    }
    return;
  }
  const cfi = highlightAt(e);
  post(cfi ? { type: 'annotation', cfi } : { type: 'tap' });
}

// ---- highlights ----
//
// Quotes saved from this PDF's text, each drawn in its colour (light grey without one) over the
// text it covers. Pages are drawn as the PDF has them (usually white), whatever the reader's
// page colour, so the light page's colours are used.

type HlPart = { cfi: string; color?: HighlightColor; a: number; b: number };
const hlParts = new Map<number, HlPart[]>(); // by page
const hlHits = new Map<number, { cfi: string; boxes: Box[] }[]>(); // what's drawn on each page, for taps
let hlRun = 0;

function setHighlights(marks: QuoteMark[]) {
  hlParts.clear();
  for (const m of marks)
    for (const s of pdfHighlight(m.cfi) ?? []) {
      const list = hlParts.get(s.page) ?? [];
      list.push({ cfi: m.cfi, color: m.color, a: s.a, b: s.b });
      hlParts.set(s.page, list);
    }
  hlRun++;
  hlHits.clear();
  for (const p of pages) {
    p.hls?.remove();
    p.hls = null;
  }
  schedule();
}

async function showHighlights(p: PageView) {
  const parts = hlParts.get(p.n);
  if (p.hls || !parts?.length || !pdf) return;
  const run = hlRun;
  const layer = document.createElement('div');
  layer.className = 'hls';
  p.hls = layer; // drawn once the page's text is in
  const t = await pageText(p.n).catch(() => null);
  if (run !== hlRun || p.hls !== layer || !t) return;
  const hits: { cfi: string; boxes: Box[] }[] = [];
  for (const part of parts) {
    const bx = boxes(t, part.a, part.b);
    const st = markStyle('quote', 'white', part.color);
    const g = document.createElement('div');
    g.className = 'hl';
    g.style.opacity = String(st.opacity);
    for (const b of bx) {
      const s = document.createElement('span');
      s.style.left = `${b.x * 100}%`;
      s.style.top = `${b.y * 100}%`;
      s.style.width = `${b.w * 100}%`;
      s.style.height = `${b.h * 100}%`;
      s.style.background = st.fill;
      g.append(s);
    }
    layer.append(g);
    hits.push({ cfi: part.cfi, boxes: bx });
  }
  hlHits.set(p.n, hits);
  addLayer(p, layer, 'hls');
}

/** The highlight under a tap, if any (the one drawn last, on top, first). */
function highlightAt(e: PointerEvent): string | null {
  const p = pageOf(e);
  const hits = p ? hlHits.get(p.n) : undefined;
  if (!p || !hits) return null;
  const r = p.el.getBoundingClientRect();
  const x = (e.clientX - r.left) / r.width;
  const y = (e.clientY - r.top) / r.height;
  for (let i = hits.length - 1; i >= 0; i--) if (hits[i].boxes.some((b) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h)) return hits[i].cfi;
  return null;
}

// ---- opening ----

function applyPrefs(p: ReaderPrefs) {
  document.documentElement.style.setProperty('--bg', THEME_COLORS[p.theme]?.bg ?? '#fff');
}

function failure(err: unknown): string {
  const name = (err as { name?: string })?.name;
  if (name === 'PasswordException') return 'it’s protected with a password, which the app can’t open.';
  if (name === 'InvalidPDFException') return 'it isn’t a PDF, or it’s damaged.';
  return err instanceof Error ? err.message : String(err);
}

async function open(file: File, cfi: string | undefined, prefs: ReaderPrefs, start?: StartPlace) {
  applyPrefs(prefs);
  let doc: PDFDocumentProxy;
  let first: { width: number; height: number };
  try {
    doc = await openPdf(await file.arrayBuffer());
    first = (await doc.getPage(1)).getViewport({ scale: 1 });
  } catch (err) {
    post({ type: 'error', message: failure(err) });
    return;
  }
  pdf = doc;
  // Every page starts the size of the first; the others' sizes follow (most PDFs' are all the same).
  pages = Array.from({ length: doc.numPages }, (_, i) => {
    const el = document.createElement('div');
    el.className = 'page';
    el.dataset.n = String(i + 1);
    const num = document.createElement('span');
    num.className = 'num';
    num.textContent = String(i + 1);
    el.append(num);
    return {
      n: i + 1,
      w: first.width,
      h: first.height,
      el,
      canvas: null,
      drawnAt: 0,
      svg: null,
      strokes: [],
      inkShown: true,
      marks: null,
      hls: null,
      text: null,
      textDivs: [],
      textInfo: null,
      textLoading: false,
    };
  });
  pagesEl.replaceChildren(...pages.map((p) => p.el));
  lastWidth = scroller.clientWidth;
  layout();

  const outline = await pdfOutline(doc).catch(() => []);
  headings = outline.map((h, i) => ({ ...h, href: `pdf:${h.page}#${i}` }));
  const meta = (await doc.getMetadata().catch(() => null)) as { info?: { Title?: string; Language?: string } } | null;
  post({
    type: 'opened',
    title: meta?.info?.Title?.trim() || file.name.replace(/\.pdf$/i, ''),
    language: meta?.info?.Language || undefined,
    toc: headings.map((h) => ({ label: h.label, href: h.href, depth: h.depth, fraction: (h.page - 1) / doc.numPages })),
    rtl: false,
  });

  // Where you were (or a quote's or event's page, or progress logged by hand).
  const at = cfi?.startsWith('pdf:')
    ? pdfPlace({ cfi, fraction: 0 }, doc.numPages)
    : start
      ? pdfPlace({ cfi: '', fraction: start.fraction }, doc.numPages)
      : { page: 1, within: 0 };
  if (pdfHighlight(cfi) && at.within > 0) goToText(at.page, at.within, 'anchor');
  else goToPage(at.page, at.within, 'anchor');
  report();
  shown = true;
  scroller.focus({ preventScroll: true });
  void loadSizes(doc);
}

/** The other pages' sizes, in the background; pages that differ are laid out again. */
async function loadSizes(doc: PDFDocumentProxy) {
  let changed = false;
  for (let n = 2; n <= doc.numPages; n++) {
    if (doc !== pdf) return;
    try {
      const vp = (await doc.getPage(n)).getViewport({ scale: 1 });
      const p = pages[n - 1];
      if (Math.abs(vp.width - p.w) > 0.5 || Math.abs(vp.height - p.h) > 0.5) {
        p.w = vp.width;
        p.h = vp.height;
        p.drawnAt = 0;
        if (p.svg) {
          p.inkShown = false;
          ensureSvg(p);
        }
        changed = true;
      }
    } catch {
      // Left the size of the first page.
    }
    if (changed && (n % 40 === 0 || n === doc.numPages)) {
      changed = false;
      relayout();
    }
  }
}

// A new window width (turning the phone, the details beside the book) lays the pages out again
// at the same place; a new height only shows more or fewer of them.
let lastWidth = 0;
new ResizeObserver(() => {
  if (!pages.length) return;
  if (scroller.clientWidth !== lastWidth) {
    lastWidth = scroller.clientWidth;
    relayout();
  } else schedule();
}).observe(scroller);

addEventListener('message', (e: MessageEvent<ToFrame>) => {
  if (e.source !== parent || e.origin !== location.origin) return;
  const m = e.data;
  switch (m.type) {
    case 'open':
      void open(m.file, m.cfi, m.prefs, m.start);
      break;
    case 'prefs':
      applyPrefs(m.prefs);
      break;
    case 'goto': {
      if (!pages.length || !m.target.startsWith('pdf:')) break;
      const hit = m.target.match(/#s(\d+)$/);
      if (hit) chosen = hitBoxes.get(Number(hit[1])) ?? null;
      const at = pdfPlace({ cfi: m.target, fraction: 0 }, pages.length);
      if ((hit || pdfHighlight(m.target)) && at.within > 0) goToText(at.page, at.within, 'jump');
      else goToPage(at.page, at.within, 'jump');
      break;
    }
    case 'fraction': {
      if (!pages.length) break;
      const at = pdfPlace({ cfi: '', fraction: m.fraction }, pages.length);
      goToPage(at.page, at.within, 'jump');
      break;
    }
    case 'turn':
      if (pages.length) turn(m.dir === 'left' || m.dir === 'prev' ? -1 : 1);
      break;
    case 'search':
      void search(m.query);
      break;
    case 'clear-search':
      // The search closes: the match you went to stays highlighted (until the next search).
      searchRun++;
      clearMarks();
      if (chosen) {
        found.set(chosen.page, chosen.boxes);
        schedule();
      }
      break;
    case 'bookmarks':
      bookmarks = m.cfis;
      if (shown) {
        const reason = moveReason;
        moveReason = 'anchor';
        report();
        moveReason = reason;
      }
      break;
    case 'annotations':
      setHighlights(m.marks);
      break;
    case 'deselect':
      document.getSelection()?.removeAllRanges();
      break;
    case 'ink':
      receiveInk(m.pages);
      break;
    case 'ink-mode':
      tool = m.tool;
      if (!tool) {
        cancelStroke();
        panning = null;
      } else document.getSelection()?.removeAllRanges(); // the pen writes instead of selecting
      scroller.classList.toggle('writing', !!tool);
      scroller.classList.toggle('erasing', tool?.tool === 'eraser');
      break;
    case 'ink-undo':
      undo();
      break;
    case 'ink-redo':
      redo();
      break;
    case 'zoom':
      if (pages.length) setZoom(m.zoom);
      break;
  }
});

post({ type: 'ready' });
