// A picture behind the app's pages (Settings → Background): how it's shown, and how muted.
// The picture is muted by a veil of the page's own colour, a little thicker at the top of
// the screen so the time, search and settings stay readable over it.
import type { AppBackground } from './types';

export const BACKGROUND_STYLES: { value: AppBackground['style']; label: string }[] = [
  { value: 'behind', label: 'Behind everything' },
  { value: 'glass', label: 'Glass cards' },
];

export const BACKGROUND_LEVELS: { value: AppBackground['level']; label: string }[] = [
  { value: 'faint', label: 'Faint' },
  { value: 'soft', label: 'Soft' },
  { value: 'medium', label: 'Medium' },
  { value: 'strong', label: 'Strong' },
];

export const BACKGROUND_FOCUS: { value: AppBackground['focus']; label: string }[] = [
  { value: 'left', label: 'Left part' },
  { value: 'center', label: 'Middle' },
  { value: 'right', label: 'Right part' },
];

/** A new picture's settings, until they're changed. */
export const NEW_BACKGROUND: Omit<AppBackground, 'image'> = { style: 'behind', level: 'medium', focus: 'right' };

// By level: the veil in the dark theme and in the light one, and how much colour the picture keeps.
const LEVELS: Record<AppBackground['level'], [number, number, number]> = {
  faint: [0.88, 0.86, 0.55],
  soft: [0.76, 0.72, 0.7],
  medium: [0.6, 0.54, 0.85],
  strong: [0.42, 0.34, 1],
};

export interface BackgroundLook {
  /** How much of the page's colour lies over the picture (0–1)… */
  veil: number;
  /** …and at the very top of the screen. */
  top: number;
  /** How much of its colour the picture keeps (1: all). */
  saturate: number;
  /** How solid glass cards are (0–1). */
  glass: number;
}

/** The numbers for a level, in the dark theme or the light one. */
export function backgroundLook(level: AppBackground['level'], dark: boolean): BackgroundLook {
  const [d, l, saturate] = LEVELS[level] ?? LEVELS.medium;
  const veil = dark ? d : l;
  return {
    veil,
    top: Math.min(0.9, veil + 0.4),
    saturate,
    glass: Math.round((dark ? 0.5 + veil * 0.3 : 0.45 + veil * 0.35) * 100) / 100,
  };
}

const oneOf = <T extends string>(options: { value: T }[], value: unknown, fallback: T): T =>
  options.some((o) => o.value === value) ? (value as T) : fallback;

/** A stored background, with anything unknown back to the default; none without a picture. */
export function cleanBackground(b: unknown): AppBackground | undefined {
  if (!b || typeof b !== 'object') return undefined;
  const r = b as Record<string, unknown>;
  if (typeof r.image !== 'string' || !r.image) return undefined;
  return {
    image: r.image,
    style: oneOf(BACKGROUND_STYLES, r.style, NEW_BACKGROUND.style),
    level: oneOf(BACKGROUND_LEVELS, r.level, NEW_BACKGROUND.level),
    focus: oneOf(BACKGROUND_FOCUS, r.focus, NEW_BACKGROUND.focus),
  };
}
