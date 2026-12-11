<script lang="ts">
	import { saveGroups, saveTiles } from '#lib/hexmap/api';
	import type { MapEditor } from '#lib/hexmap/editor.svelte';
	import { resolveCustom } from '#lib/hexmap/tiles';
	import type { TileLayer } from '#lib/types';
	import Icon from '../Icon.svelte';
	import HexSwatch from './HexSwatch.svelte';

	let { ed }: { ed: MapEditor } = $props();

	let dialog: HTMLDialogElement;
	let layer = $state<TileLayer>('terrain');
	let draft = $state<{ id: string; name: string }[]>([]);
	let assign = $state<Record<string, string>>({});
	let busy = $state(false);
	let error = $state('');
	let fresh = 0;

	export function open() {
		layer = ed.tab === 'icon' ? 'icon' : 'terrain';
		draft = ed.groups.filter((g) => g.layer === layer).map((g) => ({ id: g.id, name: g.name }));
		assign = Object.fromEntries(ed.tiles.filter((t) => t.layer === layer).map((t) => [t.id, t.groupId ?? '']));
		error = '';
		dialog.showModal();
	}

	const tiles = $derived(ed.tiles.filter((t) => t.layer === layer));

	function add() {
		draft.push({ id: `new-${++fresh}`, name: `New group ${draft.length + 1}` });
	}
	function move(i: number, d: -1 | 1) {
		const j = i + d;
		if (j < 0 || j >= draft.length) return;
		[draft[i], draft[j]] = [draft[j], draft[i]];
	}
	function remove(i: number) {
		const [g] = draft.splice(i, 1);
		for (const k of Object.keys(assign)) if (assign[k] === g.id) assign[k] = '';
	}

	async function save(e: SubmitEvent) {
		e.preventDefault();
		if (draft.some((g) => !g.name.trim())) {
			error = 'Every group needs a name.';
			return;
		}
		busy = true;
		error = '';
		try {
			const other = ed.groups.filter((g) => g.layer !== layer).map((g) => ({ id: g.id, name: g.name, layer: g.layer }));
			// new groups get server ids; remember the mapping for tile assignments
			const mine = draft.map((g) => ({ id: g.id.startsWith('new-') ? '' : g.id, name: g.name.trim(), layer }));
			const res = await saveGroups(ed.slug, [...other, ...mine]);
			const saved = res.groups;
			const savedMine = saved.slice(other.length);
			const idFor = new Map(draft.map((g, i) => [g.id, savedMine[i]?.id ?? '']));
			ed.groups = saved;

			const changed = tiles
				.map((t) => ({ t, groupId: assign[t.id] ? (idFor.get(assign[t.id]) ?? null) : null }))
				.filter(({ t, groupId }) => (t.groupId ?? null) !== groupId || (t.groupId && !saved.some((g) => g.id === t.groupId)));
			let next = ed.tiles.map((t) => (t.groupId && !saved.some((g) => g.id === t.groupId) ? { ...t, groupId: null } : t));
			if (changed.length) {
				const updated = await saveTiles(
					ed.slug,
					changed.map(({ t, groupId }) => ({ ...t, groupId }))
				);
				next = next.map((t) => updated.find((u) => u.id === t.id) ?? t);
			}
			ed.setTiles(next);
			dialog.close();
		} catch (err) {
			error = (err as Error).message;
		} finally {
			busy = false;
		}
	}
</script>

<dialog bind:this={dialog} class="map-dialog" aria-labelledby="grp-title">
	<header>
		<h2 id="grp-title">Edit {layer === 'icon' ? 'icon' : 'tile'} groups</h2>
		<button class="x" onclick={() => dialog.close()} aria-label="Close"><Icon name="close" /></button>
	</header>
	<form onsubmit={save}>
		<p class="hint">The starter groups are fixed. Your own groups appear below them in the palette, in this order.</p>
		{#if error}<p class="err" role="alert">{error}</p>{/if}
		{#if draft.length}
			<ol class="groups">
				{#each draft as g, i (g.id)}
					<li>
						<input type="text" bind:value={g.name} maxlength="40" aria-label="Group name" required />
						<button type="button" class="mini-btn" onclick={() => move(i, -1)} disabled={i === 0} aria-label="Move {g.name} up">↑</button>
						<button type="button" class="mini-btn" onclick={() => move(i, 1)} disabled={i === draft.length - 1} aria-label="Move {g.name} down">↓</button>
						<button type="button" class="mini-btn danger" onclick={() => remove(i)} aria-label="Delete {g.name}"><Icon name="trash" size={15} /></button>
					</li>
				{/each}
			</ol>
		{:else}
			<p class="empty">No custom groups yet.</p>
		{/if}
		<button type="button" class="mini-btn" onclick={add}><Icon name="plus" size={15} /> Add group</button>

		{#if tiles.length}
			<h3 class="sub">Your tiles</h3>
			<ul class="assign">
				{#each tiles as t (t.id)}
					<li>
						<HexSwatch tile={resolveCustom(t)} size={34} />
						<span class="tname">{t.name}</span>
						<select bind:value={assign[t.id]} aria-label="Group for {t.name}">
							<option value="">Ungrouped</option>
							{#each draft as g (g.id)}<option value={g.id}>{g.name}</option>{/each}
						</select>
					</li>
				{/each}
			</ul>
		{/if}

		<div class="actions">
			<button type="button" class="btn ghost" onclick={() => dialog.close()}>Cancel</button>
			<button class="btn primary" disabled={busy}>{busy ? 'Saving…' : 'Save groups'}</button>
		</div>
	</form>
</dialog>

<style>
	.groups,
	.assign {
		list-style: none;
		margin: 0.5rem 0;
		padding: 0;
		display: grid;
		gap: 0.35rem;
	}
	.groups li,
	.assign li {
		display: flex;
		align-items: center;
		gap: 0.35rem;
	}
	.groups input {
		flex: 1;
	}
	.assign {
		max-height: 16rem;
		overflow-y: auto;
	}
	.tname {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.sub {
		margin: 1rem 0 0.25rem;
		font: 600 0.95rem var(--font-display);
	}
</style>
