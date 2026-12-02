<script lang="ts">
	// The directory selector of the entry editors: every directory the editor
	// may file into, indented by level, with the chosen one's full path spelled
	// out. '' is the World root (not in a directory). Its own component, so
	// changing it never re-renders (and resets) the rest of the form.
	let {
		folders,
		value = '',
		creating = false,
		id = 'ef-dir'
	}: {
		folders: { id: string; path: string; depth: number }[];
		value?: string;
		creating?: boolean;
		id?: string;
	} = $props();
	const initial = () => value;
	let selected = $state(initial());
	const path = $derived(selected ? (folders.find((f) => f.id === selected)?.path ?? '') : '');
	const indent = (depth: number) => '  '.repeat(depth) + (depth ? '└ ' : '');
</script>

<div class="field">
	<label for={id}>Directory</label>
	<select {id} name="directoryId" bind:value={selected} aria-describedby="{id}-path">
		<option value="">World (not in a directory)</option>
		{#each folders as f (f.id)}<option value={f.id}>{indent(f.depth)}{f.path.split(' / ').at(-1)}</option>{/each}
	</select>
	<p class="hint" id="{id}-path">
		<span class="path">{path ? `World / ${path}` : 'World'}</span>.
		{creating ? 'Any entry can go in any directory.' : 'Moving it keeps its links, relations, fields and bookmarks.'}
	</p>
</div>

<style>
	.path {
		font-weight: 700;
		color: var(--ink-2);
	}
</style>
