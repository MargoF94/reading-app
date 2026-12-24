// How the app looks: its own classic look, or Task Hub (from the Task Hub design system: square,
// light and quiet, stamped-plate cards, sewn-on headings, a charcoal bar). The look itself is CSS
// (src/skins/), switched by data-skin on <html>; App keeps `skin.current` in step with Settings
// for the few parts that draw differently (icons).
import type { Skin } from './types';

export const SKINS: { value: Skin; label: string; hint: string }[] = [
  { value: 'classic', label: 'Classic', hint: '' },
  {
    value: 'taskhub',
    label: 'Task Hub',
    hint: 'Square and quiet: stamped-plate cards, sewn-on headings and a charcoal bar, in blackletter and condensed capitals. Light only.',
  },
];

export const skin = $state({ current: 'classic' as Skin });

/** Looks that are light only: the Theme setting waits while one is chosen. */
export const lightOnly = (s: Skin | undefined): boolean => s === 'taskhub';
