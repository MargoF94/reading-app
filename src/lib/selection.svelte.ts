import { SvelteSet } from 'svelte/reactivity';

/** Items ticked on a page (Library, a series, an author…) to edit them together. */
export class Selection {
  on = $state(false);
  /** Ticked ids, in the order they were ticked. */
  readonly ids = new SvelteSet<string>();

  start(): void {
    this.on = true;
  }

  stop(): void {
    this.on = false;
    this.ids.clear();
  }

  has(id: string): boolean {
    return this.ids.has(id);
  }

  toggle(id: string): void {
    if (!this.ids.delete(id)) this.ids.add(id);
  }

  /** Ticks all of these (keeping any others already ticked). */
  add(ids: string[]): void {
    for (const id of ids) this.ids.add(id);
  }

  /** Unticks these. */
  drop(ids: string[]): void {
    for (const id of ids) this.ids.delete(id);
  }
}
