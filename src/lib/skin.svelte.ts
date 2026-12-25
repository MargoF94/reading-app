// How the app looks: its own classic look, or one of the Arcadia looks, after Sleep Token's
// Even in Arcadia: soft and glassy, hairlines and carved capitals, rounded a little. Each has its
// own colours and is light or dark of its own. The looks are CSS (src/skins/arcadia.css), switched
// by data-skin="arcadia" and data-palette on <html>; App keeps `skin.current` in step with Settings
// for the few parts that draw differently (icons).
import type { Settings, Skin } from './types';

export type Look = 'classic' | 'mist' | 'dusk' | 'garden';

export const LOOKS: { value: Look; label: string; hint: string; theme?: 'light' | 'dark' }[] = [
  { value: 'classic', label: 'Classic', hint: '' },
  {
    value: 'mist',
    label: 'Rose Mist',
    hint: 'Pink blossom through morning fog: pale rose-grey and frosted glass, dusty rose for what you can press. Light.',
    theme: 'light',
  },
  {
    value: 'dusk',
    label: 'Feathered Dusk',
    hint: 'Ash and bone with blush and a thread of old gold, after the colour-reversed flamingo. Dark.',
    theme: 'dark',
  },
  {
    value: 'garden',
    label: 'Veridian & Gold',
    hint: 'Feather-beige stone, veridian green and gilt hairlines, after the two houses. Light.',
    theme: 'light',
  },
];

/** The look chosen (the first Arcadia look, "taskhub", is Rose Mist now). */
export function lookOf(s: Pick<Settings, 'skin'> | undefined): Look {
  const v: Skin | undefined = s?.skin;
  if (v === 'taskhub') return 'mist';
  return v === 'mist' || v === 'dusk' || v === 'garden' ? v : 'classic';
}

/** Light or dark, when the look decides it (the Theme setting waits meanwhile). */
export const lookTheme = (look: Look): 'light' | 'dark' | undefined => LOOKS.find((l) => l.value === look)?.theme;

export const skin = $state({ current: 'classic' as Look });
