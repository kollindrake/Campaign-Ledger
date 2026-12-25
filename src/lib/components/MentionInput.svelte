<script lang="ts">
	import { KINDS } from '#lib/nav';
	import type { EntryKind } from '#lib/types';
	import { nameLink } from '#lib/wikilinks';
	import Icon from './Icon.svelte';

	// A textarea that understands the Ledger's entry links. Typing (( (or @, or
	// the older [[) opens a searchable list of entries; picking one inserts
	// ((Entry name)), or ((unique_identifier|Entry name)) when another entry
	// has the same name. The server turns it into a reference by id (and drops
	// it if the entry isn't in this campaign or the author can't see it).
	export interface Mentionable {
		id: string;
		name: string;
		kind: EntryKind;
		/** the unique identifier */
		slug?: string;
		/** where it is filed, "Places / Harbours" */
		path?: string;
		gmOnly?: boolean;
		/** shown on embedded page cards in previews */
		summary?: string;
	}

	let {
		id,
		name,
		value = $bindable(''),
		entries,
		rows = 6,
		label,
		describedby,
		placeholder = '',
		textarea = $bindable(),
		onkeys,
		class: cls = '',
		required = false
	}: {
		id: string;
		name: string;
		value?: string;
		entries: Mentionable[];
		rows?: number;
		label?: string;
		describedby?: string;
		placeholder?: string;
		/** the underlying textarea, for editors that build on this one */
		textarea?: HTMLTextAreaElement;
		/** extra key handling, called when the mention list isn't open */
		onkeys?: (ev: KeyboardEvent) => void;
		class?: string;
		required?: boolean;
	} = $props();

	let ta = $state<HTMLTextAreaElement>();
	$effect(() => {
		textarea = ta;
	});
	let end = 0;
	let query = $state<string | null>(null);
	let start = 0;
	let active = $state(0);
	const listId = $derived(`${id}-mentions`);

	// names shared by more than one entry: those rows show the identifier, and a pick inserts it
	const shared = $derived.by(() => {
		const n = new Map<string, number>();
		for (const e of entries) {
			const k = e.name.toLocaleLowerCase();
			n.set(k, (n.get(k) ?? 0) + 1);
		}
		return n;
	});
	const isShared = (e: Mentionable) => (shared.get(e.name.toLocaleLowerCase()) ?? 0) > 1;

	const matches = $derived.by(() => {
		if (query === null) return [];
		const q = query.trim().toLocaleLowerCase();
		if (!q) return entries.slice(0, 8);
		// names that start with the query first, then names and identifiers that contain it
		const starts: Mentionable[] = [];
		const has: Mentionable[] = [];
		for (const e of entries) {
			const n = e.name.toLocaleLowerCase();
			if (n.startsWith(q)) starts.push(e);
			else if (n.includes(q) || e.slug?.includes(q.replace(/\s+/g, '_'))) has.push(e);
			if (starts.length >= 8) break;
		}
		return [...starts, ...has].slice(0, 8);
	});

	// what opened the list: (( or [[ is replaced along with a closing )) or ]] already typed
	let opener: '((' | '[[' | '@' = '((';

	function update() {
		if (!ta) return;
		const pos = ta.selectionStart;
		const before = ta.value.slice(0, pos);
		const at = /(^|[\s(])@([^\s@[\]]{0,30})$/.exec(before);
		const br = /\[\[([^\]|\n[]{0,40})$/.exec(before);
		const pa = /(^|[^\\])\(\(((?:(?!\(\(|\)\))[^|\n]){0,40})$/.exec(before);
		if (pa) {
			query = pa[2];
			start = pos - pa[2].length - 2;
			opener = '((';
			active = 0;
		} else if (at) {
			query = at[2];
			start = pos - at[2].length - 1;
			opener = '@';
			active = 0;
		} else if (br) {
			query = br[1];
			start = pos - br[1].length - 2;
			opener = '[[';
			active = 0;
		} else query = null;
		end = pos;
	}

	function pick(e: Mentionable) {
		if (!ta) return;
		const token = nameLink(e, isShared(e));
		// a closing )) or ]] that the author already typed is replaced too
		const close = ta.value.slice(end, end + 2);
		const tail = (opener === '((' && close === '))') || (opener === '[[' && close === ']]') ? 2 : 0;
		ta.focus();
		ta.setSelectionRange(start, end + tail);
		// insertText keeps the browser's undo history; fall back where it isn't supported
		if (!document.execCommand?.('insertText', false, token)) {
			ta.setRangeText(token, start, end + tail, 'end');
			ta.dispatchEvent(new Event('input', { bubbles: true }));
		}
		value = ta.value;
		query = null;
	}

	function onkeydown(ev: KeyboardEvent) {
		if (query === null || !matches.length) return onkeys?.(ev);
		if (ev.key === 'ArrowDown') {
			ev.preventDefault();
			active = (active + 1) % matches.length;
		} else if (ev.key === 'ArrowUp') {
			ev.preventDefault();
			active = (active - 1 + matches.length) % matches.length;
		} else if (ev.key === 'Enter' || ev.key === 'Tab') {
			ev.preventDefault();
			pick(matches[active]);
		} else if (ev.key === 'Escape') {
			ev.preventDefault();
			ev.stopPropagation();
			query = null;
		}
	}
</script>

<div class="mention">
	<textarea
		bind:this={ta}
		bind:value
		{id}
		{name}
		{rows}
		{placeholder}
		{required}
		class={cls}
		aria-label={label}
		aria-describedby={describedby}
		role="combobox"
		aria-autocomplete="list"
		aria-expanded={query !== null && matches.length > 0}
		aria-controls={listId}
		aria-activedescendant={query !== null && matches.length ? `${listId}-${active}` : undefined}
		oninput={update}
		onclick={update}
		onkeyup={(e) => (e.key === 'ArrowLeft' || e.key === 'ArrowRight') && update()}
		{onkeydown}
		onblur={() => setTimeout(() => (query = null), 150)}
	></textarea>
	{#if query !== null && matches.length}
		<ul class="list panel" id={listId} role="listbox" aria-label="Link to an entry">
			{#each matches as m, i (m.id)}
				<li id="{listId}-{i}" role="option" aria-selected={i === active}>
					<button type="button" tabindex="-1" onmousedown={(e) => (e.preventDefault(), pick(m))} onmouseenter={() => (active = i)}>
						<span class="ic"><Icon name={KINDS[m.kind]?.icon ?? 'file'} size="sm" /></span>
						<span class="t">
							<span class="n">{m.name}</span>
							<span class="k"
								>{m.path || 'World'}{isShared(m) && m.slug ? ' · ' : ''}{#if isShared(m) && m.slug}<code>{m.slug}</code>{/if}{m.gmOnly ? ' · GM only' : ''}</span
							>
						</span>
						<span class="kind">{KINDS[m.kind]?.singular ?? m.kind}</span>
					</button>
				</li>
			{/each}
		</ul>
	{/if}
</div>

<style>
	.mention {
		position: relative;
	}
	.list {
		position: absolute;
		z-index: 20;
		left: 0;
		right: 0;
		max-width: 26rem;
		margin: 0.2rem 0 0;
		padding: 0.25rem;
		list-style: none;
	}
	li[aria-selected='true'] button {
		background: var(--accent-soft);
	}
	button {
		display: flex;
		align-items: center;
		width: 100%;
		gap: 0.55rem;
		padding: 0.4rem 0.55rem;
		border: 0;
		border-radius: var(--radius-sm);
		background: transparent;
		cursor: pointer;
		text-align: left;
	}
	.ic {
		flex: none;
		display: grid;
		place-items: center;
		color: var(--ink-3);
	}
	.t {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
	}
	.n {
		font-weight: 700;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.k,
	.kind {
		font-size: 0.8rem;
		color: var(--ink-3);
	}
	.k {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.k code {
		font-size: 0.78rem;
	}
	.kind {
		flex: none;
	}
</style>
