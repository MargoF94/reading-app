import { describe, expect, it } from 'vitest';
import { DEFAULT_HOME, homeLayout, isDefaultHome, moveSection, showSection } from '../src/lib/home';

const ids = (l: { id: string; hidden?: boolean }[]) => l.map((s) => (s.hidden ? `(${s.id})` : s.id)).join(' ');

describe('Home layout', () => {
  it('is the default when nothing is saved', () => {
    expect(homeLayout(undefined)).toEqual(DEFAULT_HOME);
    expect(isDefaultHome(homeLayout([]))).toBe(true);
  });

  it('keeps the saved order and hidden sections', () => {
    const saved = [...DEFAULT_HOME].reverse().map((s) => (s.id === 'goals' ? { ...s, hidden: true } : s));
    const l = homeLayout(saved);
    expect(ids(l)).toBe('recent onhold waiting chapters review nextseries reading (goals) numbers upnext releases today pinned');
    expect(isDefaultHome(l)).toBe(false);
  });

  it('adds sections it didn’t know about where they’d be by default, and drops unknown ones', () => {
    // Saved before "Next in your series" and "Words to review" existed, with Pinned moved to the end and something unknown.
    const saved = ['today', 'releases', 'upnext', 'numbers', 'goals', 'reading', 'future-thing', 'chapters', 'waiting', 'onhold', 'recent', 'pinned'].map((id) => ({ id }));
    expect(ids(homeLayout(saved))).toBe('today releases upnext numbers goals reading nextseries review chapters waiting onhold recent pinned');
    // A section missing at the very start goes first.
    expect(homeLayout(DEFAULT_HOME.slice(1))[0].id).toBe('pinned');
    // Repeats count once.
    expect(homeLayout([{ id: 'goals' }, { id: 'goals', hidden: true }]).filter((s) => s.id === 'goals')).toEqual([{ id: 'goals' }]);
  });

  it('moves and hides sections', () => {
    let l = moveSection(DEFAULT_HOME, 'today', -1);
    expect(ids(l).startsWith('today pinned releases')).toBe(true);
    expect(moveSection(l, 'today', -1)).toBe(l); // already first
    expect(moveSection(DEFAULT_HOME, 'recent', 1)).toBe(DEFAULT_HOME); // already last
    l = showSection(l, 'numbers', false);
    expect(l.find((s) => s.id === 'numbers')).toEqual({ id: 'numbers', hidden: true });
    expect(showSection(l, 'numbers', true).find((s) => s.id === 'numbers')).toEqual({ id: 'numbers' });
  });
});
