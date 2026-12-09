// Framing a picture in a square icon (a character's round picture, a place's or a series'
// rounded one): zoomed in or out and moved, to show just the part you want.
//
// Sizes are in icon sides: at zoom 1 the picture's shorter side is as long as the icon's, so it
// just fills it. Zoomed out further (down to the whole picture fitting), the picture is centred
// across the way it no longer fills; otherwise it's never moved so far that the icon shows past
// its edge.
import type { IconFrame } from './types';

export const MAX_ZOOM = 5;

/** As far out as zooming goes: the whole picture fits the icon. */
export const minZoom = (ratio: number): number => Math.min(ratio, 1 / ratio);

/** The picture's width and height at a zoom, in icon sides. */
function size(ratio: number, zoom: number): { w: number; h: number } {
  return ratio >= 1 ? { w: ratio * zoom, h: zoom } : { w: zoom, h: zoom / ratio };
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const round = (v: number) => Math.round(v * 10000) / 10000;
const num = (v: unknown, fallback: number) => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);

/** The frame kept within bounds: zoom within its range, and moved no further than keeps the icon filled. */
export function clampFrame(f: IconFrame): IconFrame {
  const r = num(f.ratio, 1);
  const ratio = r > 0 ? r : 1;
  const zoom = clamp(num(f.zoom, 1), minZoom(ratio), MAX_ZOOM);
  const { w, h } = size(ratio, zoom);
  const along = (v: number, d: number) => (d <= 1 ? 0.5 : clamp(num(v, 0.5), 0.5 / d, 1 - 0.5 / d));
  return { x: along(f.x, w), y: along(f.y, h), zoom, ratio };
}

/** As saved: within bounds, its numbers rounded (placement() takes them back within bounds exactly). */
export function tidyFrame(f: IconFrame): IconFrame {
  const c = clampFrame(f);
  return { x: round(c.x), y: round(c.y), zoom: round(c.zoom), ratio: round(c.ratio) };
}

/** A stored frame, or none when it isn't one. */
export function cleanFrame(v: unknown): IconFrame | undefined {
  if (!v || typeof v !== 'object') return undefined;
  const f = v as Record<string, unknown>;
  if (typeof f.ratio !== 'number' || !(f.ratio > 0)) return undefined;
  return clampFrame({ x: num(f.x, 0.5), y: num(f.y, 0.5), zoom: num(f.zoom, 1), ratio: f.ratio });
}

/** A picture's first frame: centred, just filling the icon. */
export const startFrame = (ratio: number): IconFrame => clampFrame({ x: 0.5, y: 0.5, zoom: 1, ratio });

/** Where the picture goes in the icon: its size and the position of its top left corner, in % of the icon's side. */
export function placement(f: IconFrame): { width: number; height: number; left: number; top: number } {
  const c = clampFrame(f);
  const { w, h } = size(c.ratio, c.zoom);
  return { width: w * 100, height: h * 100, left: (0.5 - c.x * w) * 100, top: (0.5 - c.y * h) * 100 };
}

/** Dragged by (dx, dy), in icon sides: the picture moves with your finger. */
export function moveFrame(f: IconFrame, dx: number, dy: number): IconFrame {
  const { w, h } = size(f.ratio, f.zoom);
  return clampFrame({ ...f, x: f.x - dx / w, y: f.y - dy / h });
}

/**
 * Zoomed to `zoom`, keeping the bit of the picture at (px, py) where it is (measured from the
 * icon's centre, in icon sides): under your fingers, or the mouse pointer.
 */
export function zoomFrame(f: IconFrame, zoom: number, px = 0, py = 0): IconFrame {
  const before = size(f.ratio, f.zoom);
  const z = clamp(zoom, minZoom(f.ratio), MAX_ZOOM);
  const after = size(f.ratio, z);
  const ux = f.x + px / before.w;
  const uy = f.y + py / before.h;
  return clampFrame({ ...f, zoom: z, x: ux - px / after.w, y: uy - py / after.h });
}
