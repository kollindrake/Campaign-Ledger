<script lang="ts">
	import { KINDS } from '#lib/nav';
	import type { EntryKind } from '#lib/types';

	// A textarea that understands the Ledger's reference shorthand. Typing @
	// opens a searchable list of entries; picking one inserts [[id|Name]],
	// which the server turns into a reference node (and drops if the entry
	// isn't in this campaign or the author can't see it).
	export interface Mentionable {
		id: string;
		name: string;
		kind: EntryKind;
		gmOnly?: boolean;
	}

	let {
		id,
		name,
		value = $bindable(''),
		entries,
		rows = 6,
		label,
		describedby,
		placeholder = ''
	}: { id: string; name: string; value?: string; entries: Mentionable[]; rows?: number; label?: string; describedby?: string; placeholder?: string } = $props();

	let ta: HTMLTextAreaElement;
	let query = $state<string | null>(null);
	let start = 0;
	let active = $state(0);
	const listId = $derived(`${id}-mentions`);

	const matches = $derived.by(() => {
		if (query === null) return [];
		const q = query.toLocaleLowerCase();
		return entries.filter((e) => e.name.toLocaleLowerCase().includes(q)).slice(0, 8);
	});

	function update() {
		const pos = ta.selectionStart;
		const before = value.slice(0, pos);
		const m = /(^|\s)@([^\s@[\]]{0,30})$/.exec(before);
		if (m) {
			query = m[2];
			start = pos - m[2].length - 1;
			active = 0;
		} else query = null;
	}

	function pick(e: Mentionable) {
		const end = ta.selectionStart;
		const token = `[[${e.id}|${e.name}]]`;
		value = value.slice(0, start) + token + value.slice(end);
		query = null;
		requestAnimationFrame(() => {
			ta.focus();
			const caret = start + token.length;
			ta.setSelectionRange(caret, caret);
		});
	}

	function onkeydown(ev: KeyboardEvent) {
		if (query === null || !matches.length) return;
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
		<ul class="list panel" id={listId} role="listbox" aria-label="Mention an entry">
			{#each matches as m, i (m.id)}
				<li id="{listId}-{i}" role="option" aria-selected={i === active}>
					<button type="button" tabindex="-1" onmousedown={(e) => (e.preventDefault(), pick(m))}>
						<span class="n">{m.name}</span>
						<span class="k">{KINDS[m.kind]?.singular ?? m.kind}{m.gmOnly ? ' · GM only' : ''}</span>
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
		width: 100%;
		justify-content: space-between;
		gap: 1rem;
		padding: 0.4rem 0.55rem;
		border: 0;
		border-radius: var(--radius-sm);
		background: transparent;
		cursor: pointer;
		text-align: left;
	}
	.n {
		font-weight: 700;
	}
	.k {
		font-size: 0.8rem;
		color: var(--ink-3);
	}
</style>
