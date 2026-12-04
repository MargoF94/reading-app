<script lang="ts">
  import { characterHref } from '../../lib/characters';
  import { connectionsOf, flip, KIND_GROUPS, KINDS, known, linkLabel, sameLink, type Connection } from '../../lib/connections';
  import { library } from '../../lib/store.svelte';
  import { toasts } from '../../lib/toast.svelte';
  import type { Character, CharacterLink, LinkKind } from '../../lib/types';
  import { newId } from '../../lib/util';
  import Icon from '../Icon.svelte';
  import CharacterAvatar from './CharacterAvatar.svelte';
  import CharacterPicker from './CharacterPicker.svelte';

  // How a character is related to others (siblings, rivals, partners…). A connection is kept on
  // one of the two characters and shows on both pages, read the other way round on the other one.
  let {
    character = undefined,
    name,
    ensure,
  }: {
    character?: Character;
    name: string;
    /** This character's record, created if they're only known from fic tags so far. */
    ensure: () => Promise<Character>;
  } = $props();

  const list = $derived(character ? connectionsOf(character, library.characters) : []);
  const whose = (n: string) => `${n}’s`;

  let picking = $state(false);
  let busy = $state(false);
  // The connection being added or changed, as this character sees it: "{other} is {name}'s {kind}".
  let form = $state<{ editing?: Connection; other: Character; kind: LinkKind | ''; label: string; back: string; note: string } | null>(null);

  function startAdd(other: Character) {
    picking = false;
    form = { other, kind: '', label: '', back: '', note: '' };
  }

  function startEdit(c: Connection) {
    const k = known(c.link.kind) ? c.link.kind : 'other';
    form = {
      editing: c,
      other: c.other,
      kind: k,
      label: k === 'other' ? (c.link.label ?? '') : '',
      back: k === 'other' ? (c.link.back ?? '') : '',
      note: c.link.note ?? '',
    };
  }

  /** Keeps `stored` on its owner, in place of the connection with the same id (or added). */
  async function keep(ownerId: string, stored: CharacterLink) {
    const owner = library.character(ownerId);
    if (!owner) return;
    const links = owner.connections ?? [];
    const next = links.some((l) => l.id === stored.id) ? links.map((l) => (l.id === stored.id ? stored : l)) : [...links, stored];
    await library.saveCharacter({ ...owner, connections: next });
  }

  async function save(e: SubmitEvent) {
    e.preventDefault();
    const f = form;
    if (!f || busy || !f.kind) return;
    const label = f.label.trim();
    const back = f.back.trim();
    if (f.kind === 'other' && !label) return;
    busy = true;
    try {
      const me = await ensure();
      const view: CharacterLink = { id: f.editing?.stored.id ?? newId(), to: f.other.id, kind: f.kind };
      if (f.kind === 'other') {
        view.label = label;
        if (back && back !== label) view.back = back;
      }
      if (f.note.trim()) view.note = f.note.trim();
      const already = connectionsOf(library.character(me.id) ?? me, library.characters).find(
        (c) => c.stored.id !== view.id && sameLink(c.link, view),
      );
      if (already) {
        toasts.show(`${f.other.name} is already ${whose(name)} ${linkLabel(view)}.`);
        return;
      }
      // Kept where it already was; new ones on this character.
      const ownerId = f.editing?.owner.id ?? me.id;
      await keep(ownerId, ownerId === me.id ? view : flip(view, me.id));
      form = null;
    } finally {
      busy = false;
    }
  }

  async function remove(c: Connection) {
    const owner = library.character(c.owner.id);
    if (!owner) return;
    await library.saveCharacter({ ...owner, connections: (owner.connections ?? []).filter((l) => l.id !== c.stored.id) });
    form = null;
    toasts.show(`Connection to ${c.other.name} removed.`, 'info', 6000, { label: 'Undo', run: () => void keep(c.owner.id, c.stored) });
  }
</script>

<section class="connections">
  <div class="row head">
    <h2>Connections</h2>
    {#if list.length}<span class="muted small">{list.length}</span>{/if}
  </div>
  {#if list.length}
    <ul>
      {#each list as c (c.stored.id)}
        <li>
          {#if form?.editing?.stored.id === c.stored.id}
            {@render editor()}
          {:else}
            <a class="who" href={characterHref(c.other)}>
              <CharacterAvatar character={c.other} name={c.other.name} size={40} />
              <span class="txt">
                <strong>{c.other.name}</strong>
                <span class="small"><span class="rel">{linkLabel(c.link)}</span>{#if c.link.note}<span class="muted">{` · ${c.link.note}`}</span>{/if}</span>
              </span>
            </a>
            <button type="button" class="btn ghost icon small" aria-label="Change the connection to {c.other.name}" onclick={() => startEdit(c)}>
              <Icon name="edit" size={16} />
            </button>
          {/if}
        </li>
      {/each}
    </ul>
  {:else if !form}
    <p class="muted small hint">How is {name} related to other characters? Add family, partners, friends, rivals, mentors…</p>
  {/if}
  {#if form && !form.editing}{@render editor()}{/if}
  {#if !form}
    <button type="button" class="btn small add" onclick={() => (picking = true)}><Icon name="plus" size={16} /> Add a connection</button>
  {/if}

  <CharacterPicker
    open={picking}
    title="Connect {name} to…"
    exclude={character ? [character.id] : []}
    onpick={startAdd}
    onclose={() => (picking = false)}
  />
</section>

{#snippet editor()}
  {#if form}
    <form class="card editor" onsubmit={save}>
      <div class="sentence">
        <CharacterAvatar character={form.other} name={form.other.name} size={32} />
        <span><strong>{form.other.name}</strong>{` is ${whose(name)}`}</span>
        <label class="visually-hidden" for="link-kind">What {form.other.name} is to {name}</label>
        <select id="link-kind" bind:value={form.kind} required>
          <option value="" disabled>choose…</option>
          {#each KIND_GROUPS as g (g.label)}
            <optgroup label={g.label}>
              {#each g.kinds as k (k)}<option value={k}>{KINDS[k].label}</option>{/each}
            </optgroup>
          {/each}
          <option value="other">something else…</option>
        </select>
        {#if form.kind === 'other'}
          <label class="visually-hidden" for="link-label">In your words</label>
          <!-- svelte-ignore a11y_autofocus -->
          <input id="link-label" bind:value={form.label} required autocomplete="off" placeholder="e.g. bodyguard" autofocus />
        {/if}
      </div>
      {#if form.kind === 'other'}
        <div class="sentence">
          <span>{`and ${name} is ${whose(form.other.name)}`}</span>
          <label class="visually-hidden" for="link-back">The other way round</label>
          <input id="link-back" bind:value={form.back} autocomplete="off" placeholder={form.label.trim() ? `${form.label.trim()} (the same)` : 'e.g. charge'} />
        </div>
      {/if}
      <label class="field">
        <span>Note <span class="muted">(optional)</span></span>
        <input bind:value={form.note} autocomplete="off" placeholder="e.g. twins; from book 2 on" />
      </label>
      <div class="row buttons">
        <button type="submit" class="btn primary" disabled={busy}>Save</button>
        <button type="button" class="btn ghost" onclick={() => (form = null)}>Cancel</button>
        {#if form.editing}
          {@const c = form.editing}
          <button type="button" class="btn ghost danger" onclick={() => remove(c)}>Remove</button>
        {/if}
      </div>
    </form>
  {/if}
{/snippet}

<style>
  .head {
    justify-content: space-between;
  }

  h2 {
    margin: 0;
  }

  .hint {
    margin: 0.3rem 0 0;
  }

  ul,
  .hint,
  .editor {
    max-width: 760px;
  }

  ul {
    list-style: none;
    margin: 0.3rem 0 0;
    padding: 0;
  }

  li {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    padding: 0.45rem 0;
    border-bottom: 1px solid var(--border);
  }

  .who {
    display: flex;
    align-items: center;
    gap: 0.7rem;
    flex: 1;
    min-width: 0;
    color: var(--text);
    text-decoration: none;
  }

  .who:hover strong {
    color: var(--accent);
  }

  .txt {
    display: flex;
    flex-direction: column;
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .rel {
    color: var(--accent);
    font-weight: 600;
  }

  .add {
    margin-top: 0.6rem;
  }

  .editor {
    display: grid;
    gap: 0.65rem;
    width: 100%;
    margin-top: 0.4rem;
  }

  li .editor {
    margin-top: 0;
  }

  .sentence {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem;
  }

  .sentence select {
    width: auto;
  }

  .sentence input {
    flex: 1 1 9rem;
    width: auto;
    min-width: 0;
  }

  .buttons {
    gap: 0.5rem;
    flex-wrap: wrap;
  }

  .danger {
    color: var(--danger);
  }
</style>
