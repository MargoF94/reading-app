// A book's page takes on its cover's colour: a soft wash of it at the top of the page, and
// links and buttons in a shade of it that's easy to read. The colour is the cover picture's
// most common one, favouring vivid colours over greys.

export type Rgb = [number, number, number];

/** The page backgrounds (--bg in app.css), light and dark. */
const BG_LIGHT: Rgb = [0xe8, 0xe9, 0xea];
const BG_DARK: Rgb = [0x11, 0x13, 0x15];
const WHITE: Rgb = [255, 255, 255];
const BLACK: Rgb = [0, 0, 0];

/** The most common colour among the pixels (RGBA, as canvas gives them), vivid ones counting more. */
export function dominantColour(data: ArrayLike<number>): Rgb | null {
  const buckets = new Map<number, { n: number; r: number; g: number; b: number }>();
  for (let i = 0; i + 3 < data.length; i += 4) {
    if (data[i + 3] < 128) continue; // see-through
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const max = Math.max(r, g, b);
    const weight = 1 + (max ? (max - Math.min(r, g, b)) / max : 0) * 2;
    const key = ((r >> 5) << 6) | ((g >> 5) << 3) | (b >> 5);
    let e = buckets.get(key);
    if (!e) buckets.set(key, (e = { n: 0, r: 0, g: 0, b: 0 }));
    e.n += weight;
    e.r += r * weight;
    e.g += g * weight;
    e.b += b * weight;
  }
  let best: { n: number; r: number; g: number; b: number } | undefined;
  for (const e of buckets.values()) if (!best || e.n > best.n) best = e;
  return best ? [Math.round(best.r / best.n), Math.round(best.g / best.n), Math.round(best.b / best.n)] : null;
}

const cache = new Map<string, Promise<Rgb | null>>();

/** The main colour of the picture at `src`; null when it can't be read (e.g. another site's picture that doesn't allow it). */
export function imageColour(src: string): Promise<Rgb | null> {
  let p = cache.get(src);
  if (!p) {
    p = new Promise<Rgb | null>((resolve) => {
      const img = new Image();
      if (!/^(blob|data):/.test(src)) img.crossOrigin = 'anonymous';
      img.onload = () => {
        try {
          const canvas = document.createElement('canvas');
          canvas.width = 30;
          canvas.height = 45;
          const g = canvas.getContext('2d', { willReadFrequently: true });
          if (!g) return resolve(null);
          g.drawImage(img, 0, 0, canvas.width, canvas.height);
          resolve(dominantColour(g.getImageData(0, 0, canvas.width, canvas.height).data));
        } catch {
          resolve(null);
        }
      };
      img.onerror = () => resolve(null);
      img.src = src;
    });
    cache.set(src, p);
  }
  return p;
}

// ---- a cover's colour, remembered on this device ----

const STORE_KEY = 'reading-app:cover-colours';
/** Days before trying again a cover whose colours couldn't be read. */
const RETRY_DAYS = 30;
type Stored = Rgb | number; // the colour, or the day it couldn't be read

let stored: Record<string, Stored> | null = null;
let saveTimer: ReturnType<typeof setTimeout> | undefined;
const today = () => Math.floor(Date.now() / 86_400_000);

function remembered(): Record<string, Stored> {
  if (!stored) {
    try {
      stored = JSON.parse(localStorage.getItem(STORE_KEY) ?? '{}') ?? {};
    } catch {
      stored = {};
    }
  }
  return stored!;
}

function remember(url: string, value: Stored) {
  const all = remembered();
  delete all[url]; // newest last
  all[url] = value;
  const keys = Object.keys(all);
  for (const k of keys.slice(0, Math.max(0, keys.length - 3000))) delete all[k];
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(all));
    } catch {
      /* storage full or blocked: worked out again next time */
    }
  }, 1000);
}

/** The colour already worked out for a cover, if any (undefined: not yet; null: can't be read). */
export function knownCoverColour(coverUrl: string): Rgb | null | undefined {
  const v = remembered()[coverUrl];
  if (Array.isArray(v)) return v;
  if (typeof v === 'number' && today() - v < RETRY_DAYS) return null;
  return undefined;
}

// A few covers at a time, so a big shelf doesn't hold up the page.
let running = 0;
const waiting: (() => void)[] = [];
async function inTurn<T>(job: () => Promise<T>): Promise<T> {
  if (running >= 4) await new Promise<void>((go) => waiting.push(go));
  running++;
  try {
    return await job();
  } finally {
    running--;
    waiting.shift()?.();
  }
}

const pending = new Map<string, Promise<Rgb | null>>();

/**
 * The main colour of a cover (an uploaded one, or a picture on another website), remembered on
 * this device. `src` gives a displayable address for the cover (lib/covers.ts coverSrc).
 */
export function coverColour(coverUrl: string, src: (coverUrl: string) => Promise<string | null>): Promise<Rgb | null> {
  const known = knownCoverColour(coverUrl);
  if (known !== undefined) return Promise.resolve(known);
  let p = pending.get(coverUrl);
  if (!p) {
    p = inTurn(async () => {
      const at = await src(coverUrl);
      if (!at) return null; // not downloaded yet (offline): try again later
      const c = await imageColour(at);
      remember(coverUrl, c ?? today());
      return c;
    }).finally(() => pending.delete(coverUrl));
    pending.set(coverUrl, p);
  }
  return p;
}

const linear = (v: number) => {
  const c = v / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};

/** Relative luminance (WCAG). */
export const luminance = ([r, g, b]: Rgb): number => 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);

/** Contrast ratio (WCAG): 4.5 or more reads well as text. */
export function contrast(a: Rgb, b: Rgb): number {
  const x = luminance(a);
  const y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

/** `t` of `a` and the rest `b`. */
export const mix = (a: Rgb, b: Rgb, t: number): Rgb => [0, 1, 2].map((i) => Math.round(a[i] * t + b[i] * (1 - t))) as Rgb;

const saturation = ([r, g, b]: Rgb) => {
  const max = Math.max(r, g, b);
  return max ? (max - Math.min(r, g, b)) / max : 0;
};

/** A shade of `c` that reads well on every one of `backgrounds`: darker on light pages, lighter on dark ones. */
export function readableShade(c: Rgb, backgrounds: Rgb[], dark: boolean): Rgb {
  const towards = dark ? WHITE : BLACK;
  for (let t = 1; t > 0; t -= 0.05) {
    const shade = mix(c, towards, t);
    if (backgrounds.every((bg) => contrast(shade, bg) >= 4.5)) return shade;
  }
  return towards;
}

const css = ([r, g, b]: Rgb) => `rgb(${r} ${g} ${b})`;

export interface PageTint {
  /** CSS variables, for light pages (-l) and dark ones (-d); the page picks by theme. */
  vars: Record<string, string>;
  /** False for greyish covers: the page keeps its usual accent colour. */
  vivid: boolean;
}

/** The colours of a book's page for a cover whose main colour is `c`. */
export function pageTint(c: Rgb): PageTint {
  const vivid = saturation(c) >= 0.15;
  const vars: Record<string, string> = {};
  const themes = [
    { k: 'l', bg: BG_LIGHT, dark: false, top: 0.24, middle: 0.08, soft: 0.18 },
    { k: 'd', bg: BG_DARK, dark: true, top: 0.34, middle: 0.12, soft: 0.3 },
  ];
  for (const { k, bg, dark, top, middle, soft } of themes) {
    const washTop = mix(c, bg, top);
    vars[`--wash-top-${k}`] = css(washTop);
    vars[`--wash-middle-${k}`] = css(mix(c, bg, middle));
    if (vivid) {
      vars[`--cover-accent-${k}`] = css(readableShade(c, [washTop, bg], dark));
      vars[`--cover-accent-soft-${k}`] = css(mix(c, bg, soft));
    }
  }
  return { vars, vivid };
}

/** The variables as an inline style. */
export const styleOf = (vars: Record<string, string>): string =>
  Object.entries(vars)
    .map(([k, v]) => `${k}: ${v}`)
    .join('; ');
