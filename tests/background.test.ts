import { describe, expect, it } from 'vitest';
import { backgroundLook, cleanBackground, NEW_BACKGROUND } from '../src/lib/background';

describe('backgroundLook', () => {
  it('mutes more at the top of the screen, never past 0.9', () => {
    expect(backgroundLook('medium', true)).toEqual({ veil: 0.6, top: 0.9, saturate: 0.85, glass: 0.68 });
    expect(backgroundLook('strong', true).top).toBeCloseTo(0.82);
    expect(backgroundLook('faint', true).top).toBe(0.9);
  });

  it('has its own numbers for the light theme', () => {
    expect(backgroundLook('medium', false)).toEqual({ veil: 0.54, top: 0.9, saturate: 0.85, glass: 0.64 });
  });

  it('mutes less from Faint to Strong', () => {
    const veils = (['faint', 'soft', 'medium', 'strong'] as const).map((l) => backgroundLook(l, true).veil);
    expect([...veils].sort((a, b) => b - a)).toEqual(veils);
  });

  it('takes an unknown level as Medium', () => {
    expect(backgroundLook('loud' as never, true)).toEqual(backgroundLook('medium', true));
  });
});

describe('cleanBackground', () => {
  it('is nothing without a picture', () => {
    expect(cleanBackground(undefined)).toBeUndefined();
    expect(cleanBackground({ style: 'glass' })).toBeUndefined();
    expect(cleanBackground({ image: '' })).toBeUndefined();
  });

  it('keeps known choices and puts unknown ones back to the default', () => {
    expect(cleanBackground({ image: 'repo:images/bg.webp', style: 'glass', level: 'soft', focus: 'left' })).toEqual({
      image: 'repo:images/bg.webp',
      style: 'glass',
      level: 'soft',
      focus: 'left',
    });
    expect(cleanBackground({ image: 'repo:images/bg.webp', style: 'tiles', level: 9 })).toEqual({ image: 'repo:images/bg.webp', ...NEW_BACKGROUND });
  });

  it('starts a new picture behind everything, at Medium, showing its right part on a phone', () => {
    expect(NEW_BACKGROUND).toEqual({ style: 'behind', level: 'medium', focus: 'right' });
  });
});
