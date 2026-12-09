import { describe, expect, it } from 'vitest';
import { clampFrame, cleanFrame, MAX_ZOOM, minZoom, moveFrame, placement, startFrame, tidyFrame, zoomFrame } from '../src/lib/iconFrame';

describe('placement', () => {
  it('starts centred, the shorter side just filling the icon', () => {
    // A picture twice as wide as it's tall.
    expect(placement(startFrame(2))).toEqual({ width: 200, height: 100, left: -50, top: 0 });
    // Taller than wide.
    expect(placement(startFrame(0.5))).toEqual({ width: 100, height: 200, left: 0, top: -50 });
  });

  it('shows the chosen point at the centre', () => {
    // Zoomed in 2×, the point a quarter of the way across and down at the centre.
    expect(placement({ x: 0.25, y: 0.25, zoom: 2, ratio: 1 })).toEqual({ width: 200, height: 200, left: 0, top: 0 });
  });
});

describe('clampFrame', () => {
  it('never shows past the picture’s edge when it fills the icon', () => {
    expect(clampFrame({ x: 0, y: 1, zoom: 1, ratio: 2 })).toEqual({ x: 0.25, y: 0.5, zoom: 1, ratio: 2 });
    const p = placement({ x: -3, y: 9, zoom: 3, ratio: 1 });
    expect(p.left).toBe(0);
    expect(p.top + p.height).toBe(100);
  });

  it('zooms out as far as the whole picture fitting, centred', () => {
    expect(minZoom(2)).toBe(0.5);
    expect(minZoom(0.75)).toBe(0.75);
    const p = placement({ x: 0.9, y: 0.1, zoom: 0.1, ratio: 2 });
    expect(p).toEqual({ width: 100, height: 50, left: 0, top: 25 });
  });

  it('zooms in no further than the most', () => {
    expect(clampFrame({ x: 0.5, y: 0.5, zoom: 40, ratio: 1 }).zoom).toBe(MAX_ZOOM);
  });
});

describe('moveFrame', () => {
  it('moves the picture with the finger', () => {
    const f = { x: 0.5, y: 0.5, zoom: 2, ratio: 1 };
    // Dragged right by a quarter of the icon: the picture's centre moves right, showing more of its left.
    const moved = moveFrame(f, 0.25, 0);
    expect(moved.x).toBeCloseTo(0.375);
    expect(placement(moved).left - placement(f).left).toBeCloseTo(25);
  });
});

describe('zoomFrame', () => {
  it('keeps the point under the fingers in place', () => {
    const f = { x: 0.5, y: 0.5, zoom: 1, ratio: 1 };
    // Zooming in 2× around a point a quarter of the icon right of its centre.
    const z = zoomFrame(f, 2, 0.25, 0);
    const before = placement(f);
    const after = placement(z);
    // That point of the picture: 75% across the icon before, and after.
    const at = (p: typeof before) => (75 - p.left) / p.width;
    expect(at(after)).toBeCloseTo(at(before));
    expect(z.zoom).toBe(2);
  });

  it('stays within the zoom range', () => {
    expect(zoomFrame(startFrame(1), 0.01).zoom).toBe(1);
    expect(zoomFrame(startFrame(1), 99).zoom).toBe(MAX_ZOOM);
  });
});

describe('tidyFrame', () => {
  it('rounds for saving, and the picture still fills the icon exactly', () => {
    const t = tidyFrame({ x: 0, y: 0.5, zoom: 3, ratio: 1 });
    expect(t).toEqual({ x: 0.1667, y: 0.5, zoom: 3, ratio: 1 });
    expect(placement({ ...t, x: 0.16661 }).left).toBe(0);
  });
});

describe('cleanFrame', () => {
  it('takes a stored frame, within bounds', () => {
    expect(cleanFrame({ x: 0.5, y: 0.5, zoom: 1, ratio: 1.5 })).toEqual({ x: 0.5, y: 0.5, zoom: 1, ratio: 1.5 });
    expect(cleanFrame({ x: 'a', zoom: 2, ratio: 1 })).toEqual({ x: 0.5, y: 0.5, zoom: 2, ratio: 1 });
  });

  it('is nothing for anything else', () => {
    expect(cleanFrame(undefined)).toBeUndefined();
    expect(cleanFrame({ x: 0.5 })).toBeUndefined();
    expect(cleanFrame({ ratio: 0 })).toBeUndefined();
  });
});
