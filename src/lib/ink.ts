// Handwriting on PDF pages. Strokes keep their points relative to the page (0–1 across and down),
// so they stay in place at any zoom and on any screen. Points are packed small for syncing: two
// bytes each across and down, one for pressure. Drawn smooth with perfect-freehand.
import { getStroke } from 'perfect-freehand';
import type { InkPage, InkStroke } from './types';

/** One record per page written on: the same id on every device, so pages merge by the newest. */
export const inkId = (fileId: string, page: number): string => `ink:${fileId}:${page}`;

/** A point as drawn: across and down the page (0–1), and pressure (0–1). */
export type InkPoint = [x: number, y: number, pressure: number];

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

/** Packs points into base64: x and y as 16-bit, pressure as 8-bit (5 bytes a point). */
export function packPoints(points: InkPoint[]): string {
  const bytes = new Uint8Array(points.length * 5);
  points.forEach(([x, y, p], i) => {
    const qx = Math.round(clamp01(x) * 65535);
    const qy = Math.round(clamp01(y) * 65535);
    const o = i * 5;
    bytes[o] = qx & 255;
    bytes[o + 1] = qx >> 8;
    bytes[o + 2] = qy & 255;
    bytes[o + 3] = qy >> 8;
    bytes[o + 4] = Math.round(clamp01(p) * 255);
  });
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

export function unpackPoints(packed: string): InkPoint[] {
  let bin: string;
  try {
    bin = atob(packed);
  } catch {
    return [];
  }
  const out: InkPoint[] = [];
  for (let o = 0; o + 4 < bin.length; o += 5) {
    const x = (bin.charCodeAt(o) | (bin.charCodeAt(o + 1) << 8)) / 65535;
    const y = (bin.charCodeAt(o + 2) | (bin.charCodeAt(o + 3) << 8)) / 65535;
    out.push([x, y, bin.charCodeAt(o + 4) / 255]);
  }
  return out;
}

/**
 * Keeps a point only once it's moved far enough from the last one kept (in page widths), so a
 * stroke stays small without losing its shape.
 */
export function addPoint(points: InkPoint[], p: InkPoint, minStep = 0.0012): boolean {
  const last = points.at(-1);
  if (last && Math.hypot(p[0] - last[0], p[1] - last[1]) < minStep) return false;
  points.push(p);
  return true;
}

/** The pens and markers on offer. */
export const PEN_COLORS = ['#2b2a33', '#b03a48', '#2f5fb3', '#2f7a4f'];
export const MARKER_COLORS = ['#f5d547', '#f29bb5', '#8fd3c1'];
/** What each colour is called, for screen readers. */
export const INK_COLOR_NAMES: Record<string, string> = {
  '#2b2a33': 'Black',
  '#b03a48': 'Red',
  '#2f5fb3': 'Blue',
  '#2f7a4f': 'Green',
  '#f5d547': 'Yellow',
  '#f29bb5': 'Pink',
  '#8fd3c1': 'Mint',
};
export const PEN_SIZES = { fine: 0.0028, medium: 0.0045, bold: 0.0075 } as const;
export const MARKER_SIZE = 0.022;

/** SVG for drawing in a page of 1000 units across (and `ratio` × 1000 down). */
export const INK_WIDTH = 1000;

/** An SVG path for a stroke, in a page 1000 units across and `ratio` × 1000 down. */
export function strokePath(stroke: Pick<InkStroke, 'tool' | 'size' | 'pressure'>, points: InkPoint[], ratio: number): string {
  if (!points.length) return '';
  const scaled = points.map(([x, y, p]) => [x * INK_WIDTH, y * INK_WIDTH * ratio, p]);
  const marker = stroke.tool === 'marker';
  const outline = getStroke(scaled, {
    size: stroke.size * INK_WIDTH,
    thinning: marker ? 0 : 0.6,
    smoothing: 0.55,
    streamline: marker ? 0.6 : 0.45,
    simulatePressure: !marker && !stroke.pressure,
    start: { cap: true, taper: 0 },
    end: { cap: true, taper: 0 },
    last: true,
  });
  return pathFrom(outline);
}

// From perfect-freehand's own docs: an outline as a smooth closed path.
function pathFrom(outline: number[][]): string {
  if (!outline.length) return '';
  const d: (string | number)[] = ['M', ...outline[0].map(r), 'Q'];
  for (let i = 0; i < outline.length; i++) {
    const [x0, y0] = outline[i];
    const [x1, y1] = outline[(i + 1) % outline.length];
    d.push(r(x0), r(y0), r((x0 + x1) / 2), r((y0 + y1) / 2));
  }
  d.push('Z');
  return d.join(' ');
}

const r = (n: number) => Math.round(n * 10) / 10;

/** Whether the eraser at (x, y) (page-relative), of radius `radius` (page widths), touches a stroke. */
export function touches(stroke: InkStroke, points: InkPoint[], x: number, y: number, radius: number, ratio: number): boolean {
  // Measured in page widths both ways, so a page's height counts as `ratio` widths.
  const reach = radius + stroke.size / 2;
  const py = y * ratio;
  for (let i = 0; i < points.length; i++) {
    const [ax, ay] = points[i];
    const [bx, by] = points[i + 1] ?? points[i];
    if (distToSegment(x, py, ax, ay * ratio, bx, by * ratio) <= reach) return true;
  }
  return false;
}

function distToSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  const len = dx * dx + dy * dy;
  const t = len ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len)) : 0;
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

/** A page's strokes as one string, to tell whether two copies are the same. */
export const inkKey = (strokes: InkStroke[]): string =>
  strokes.map((s) => `${s.tool}|${s.color}|${s.size}|${s.pressure ? 1 : 0}|${s.points}`).join('\n');

/** A page's record with these strokes (a new one, or the existing one changed). */
export function withStrokes(existing: InkPage | undefined, base: Pick<InkPage, 'itemId' | 'fileId' | 'page'>, strokes: InkStroke[], now: string): InkPage {
  return {
    ...(existing ?? { createdAt: now }),
    ...base,
    id: inkId(base.fileId, base.page),
    updatedAt: now,
    strokes,
    deleted: undefined,
  } as InkPage;
}
