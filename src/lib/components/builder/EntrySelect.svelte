<script lang="ts">
	import { KINDS } from '#lib/nav';
	import type { EntryKind } from '#lib/types';

	export interface PickEntry {
		id: string;
		name: string;
		kind: EntryKind;
		gmOnly: boolean;
	}

	// An entry picker: type to filter, then choose. Grouped by kind.
	let {
		entries,
		value = '',
		kinds,
		id,
		emptyLabel = '— None —',
		exclude = [],
		onchange
	}: { entries: PickEntry[]; value?: string; kinds?: EntryKind[]; id: string; emptyLabel?: string; exclude?: string[]; onchange: (v: string) => void } = $props();

	let q = $state('');
	const pool = $derived(entries.filter((e) => (!kinds || kinds.includes(e.kind)) && !exclude.includes(e.id)));
	const shown = $derived(q ? pool.filter((e) => e.name.toLocaleLowerCase().includes(q.toLocaleLowerCase())) : pool);
	const groups = $derived(
		(Object.keys(KINDS) as EntryKind[]).map((k) => ({ kind: k, label: KINDS[k].label, items: shown.filter((e) => e.kind === k) })).filter((g) => g.items.length)
	);
</script>

<div class="entry-select">
	{#if pool.length > 12}
		<input type="search" class="filter" placeholder="Filter entries…" bind:value={q} aria-label="Filter entries" />
	{/if}
	<select {id} {value} onchange={(e) => onchange(e.currentTarget.value)}>
		<option value="">{emptyLabel}</option>
		{#if value && !shown.some((e) => e.id === value)}
			{@const cur = entries.find((e) => e.id === value)}
			<option {value}>{cur ? cur.name : 'Missing entry'}</option>
		{/if}
		{#each groups as g (g.kind)}
			<optgroup label={g.label}>
				{#each g.items as e (e.id)}<option value={e.id}>{e.name}{e.gmOnly ? ' (GM only)' : ''}</option>{/each}
			</optgroup>
		{/each}
	</select>
</div>

<style>
	.entry-select {
		display: flex;
		flex-direction: column;
		gap: 0.3rem;
	}
	.filter {
		font-size: 0.875rem;
	}
</style>
