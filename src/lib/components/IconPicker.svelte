<script lang="ts">
	// A searchable picker over every Lucide icon, for directory icons. It
	// submits the chosen Lucide id in a hidden input called `name`. The
	// catalog and the full icon set load when the picker first opens.
	import Icon from './Icon.svelte';
	import { canonicalIcon } from '#lib/icons/registry';
	import { iconLabel, loadCatalog, searchIcons, type IconEntry } from '#lib/icons/catalog';
	import { loadAllIcons } from '#lib/icons/lucide-all';
	import { tick } from 'svelte';

	let {
		name = 'icon',
		value = $bindable('folder'),
		color = null,
		id,
		label = 'Icon'
	}: {
		name?: string;
		value?: string;
		/** the directory's colour, shown on the previews */
		color?: string | null;
		id: string;
		label?: string;
	} = $props();

	/** Shown before anything is typed: common choices for organising a world. Search reaches all of Lucide. */
	const SUGGESTED = [
		'folder', 'folder-open', 'book-open', 'book', 'library', 'scroll', 'file-text', 'notebook',
		'globe', 'map', 'map-pin', 'compass', 'mountain', 'tree-pine', 'waves-horizontal', 'castle',
		'landmark', 'house', 'tent', 'ship', 'users', 'user', 'crown', 'shield',
		'sword', 'swords', 'flag', 'gem', 'coins', 'skull', 'ghost', 'flame',
		'sparkles', 'wand-sparkles', 'moon', 'sun', 'star', 'heart', 'calendar-days', 'rotate-ccw-clock',
		'hourglass', 'dices', 'key-round', 'lock', 'eye', 'feather', 'paw-print', 'bug'
	];
	const PAGE = 120;

	let open = $state(false);
	let query = $state('');
	let all = $state<IconEntry[] | null>(null);
	let active = $state(0);
	let shown = $state(PAGE);
	let root = $state<HTMLDivElement>();
	let input = $state<HTMLInputElement>();
	let grid = $state<HTMLUListElement>();

	const current = $derived(canonicalIcon(value));
	const results = $derived.by(() => {
		if (!all) return [];
		if (query.trim()) return searchIcons(all, query);
		const byName = new Map(all.map((e) => [e.name, e]));
		const first = [current, ...SUGGESTED.filter((n) => n !== current)];
		return first.map((n) => byName.get(n) ?? { name: n, tags: '' });
	});
	const visible = $derived(results.slice(0, shown));
	const listId = $derived(`${id}-list`);
	const optionId = (i: number) => `${id}-opt-${i}`;

	async function show() {
		open = true;
		query = '';
		shown = PAGE;
		await tick();
		input?.focus();
		const [list] = await Promise.all([loadCatalog(), loadAllIcons()]);
		all = list;
		active = 0;
	}
	function close(refocus = true) {
		open = false;
		if (refocus) root?.querySelector<HTMLButtonElement>('.trigger')?.focus();
	}
	function choose(n: string) {
		value = n;
		close();
	}
	function columns() {
		if (!grid) return 8;
		return Math.max(1, getComputedStyle(grid).gridTemplateColumns.split(' ').length);
	}
	async function move(to: number) {
		if (!visible.length) return;
		active = Math.max(0, Math.min(visible.length - 1, to));
		await tick();
		document.getElementById(optionId(active))?.scrollIntoView({ block: 'nearest' });
	}
	function keys(e: KeyboardEvent) {
		const cols = columns();
		if (e.key === 'ArrowRight') move(active + 1);
		else if (e.key === 'ArrowLeft') move(active - 1);
		else if (e.key === 'ArrowDown') move(active + cols);
		else if (e.key === 'ArrowUp') move(active - cols);
		else if (e.key === 'PageDown') move(active + cols * 4);
		else if (e.key === 'PageUp') move(active - cols * 4);
		else if (e.key === 'Home' && e.ctrlKey) move(0);
		else if (e.key === 'End' && e.ctrlKey) move(visible.length - 1);
		else if (e.key === 'Enter') {
			if (visible[active]) choose(visible[active].name);
		} else if (e.key === 'Escape') close();
		else return;
		e.preventDefault();
		e.stopPropagation();
	}
	function outside(e: FocusEvent) {
		const next = e.relatedTarget as Node | null;
		if (open && next && !root?.contains(next)) close(false);
	}
	$effect(() => {
		if (!open) return;
		const down = (e: PointerEvent) => {
			if (root && !root.contains(e.target as Node)) close(false);
		};
		document.addEventListener('pointerdown', down);
		return () => document.removeEventListener('pointerdown', down);
	});
	$effect(() => {
		// a new search starts at its best match
		void query;
		active = 0;
		shown = PAGE;
	});
</script>

<div class="picker" bind:this={root} onfocusout={outside} style:--pick-color={color || undefined}>
	<input type="hidden" {name} value={value} />
	<button
		type="button"
		class="trigger btn ghost"
		{id}
		aria-haspopup="dialog"
		aria-expanded={open}
		aria-label="{label}: {iconLabel(current || 'folder')}. Choose an icon"
		data-tip="Choose an icon"
		onclick={() => (open ? close() : show())}
	>
		<span class="swatch"><Icon name={current || 'folder'} size="nav" /></span>
		<span class="current">{iconLabel(current || 'folder')}</span>
		<Icon name="chevron-down" size="sm" />
	</button>

	{#if open}
		<div class="panel" role="dialog" aria-label="Choose an icon">
			<label class="visually-hidden" for="{id}-q">Search icons</label>
			<div class="search">
				<Icon name="search" size="sm" />
				<input
					id="{id}-q"
					bind:this={input}
					bind:value={query}
					type="search"
					role="combobox"
					aria-expanded="true"
					aria-controls={listId}
					aria-activedescendant={visible[active] ? optionId(active) : undefined}
					aria-autocomplete="list"
					placeholder="Search icons: castle, ship, magic…"
					autocomplete="off"
					spellcheck="false"
					onkeydown={keys}
				/>
			</div>
			<p class="hint" aria-live="polite">
				{#if !all}Loading icons…{:else if !query.trim()}Suggestions. Type to search all {all.length.toLocaleString()} Lucide icons.{:else if results.length}{results.length.toLocaleString()} {results.length === 1 ? 'icon' : 'icons'}{:else}No icons match “{query}”.{/if}
			</p>
			<ul class="grid" id={listId} role="listbox" aria-label="Icons" bind:this={grid}>
				{#each visible as e, i (e.name)}
					<!-- keyboard: arrows and Enter in the search box move through and pick options (aria-activedescendant) -->
					<!-- svelte-ignore a11y_click_events_have_key_events -->
					<li
						id={optionId(i)}
						role="option"
						aria-selected={e.name === current}
						aria-label={iconLabel(e.name)}
						data-tip={iconLabel(e.name)}
						class:active={i === active}
						class:selected={e.name === current}
						onpointerdown={(ev) => ev.preventDefault()}
						onclick={() => choose(e.name)}
						onpointermove={() => (active = i)}
					>
						<Icon name={e.name} size="lg" />
					</li>
				{/each}
			</ul>
			{#if results.length > shown}
				<button type="button" class="btn ghost small more" onclick={() => (shown += PAGE)}>Show more ({(results.length - shown).toLocaleString()} left)</button>
			{/if}
		</div>
	{/if}
</div>

<style>
	.picker {
		position: relative;
		display: inline-block;
	}
	.trigger {
		display: inline-flex;
		align-items: center;
		gap: 0.45rem;
		min-height: 2.4rem;
	}
	.swatch {
		display: inline-flex;
		color: var(--pick-color, currentColor);
	}
	.current {
		max-width: 11rem;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.panel {
		position: absolute;
		z-index: 40;
		top: calc(100% + 0.3rem);
		left: 0;
		width: min(24rem, calc(100vw - 2rem));
		padding: 0.6rem;
		border: 1px solid var(--rule-strong, var(--rule));
		border-radius: var(--radius-sm);
		background: var(--surface);
		color: var(--ink);
		box-shadow: 0 10px 28px rgb(0 0 0 / 0.22);
	}
	.search {
		display: flex;
		align-items: center;
		gap: 0.4rem;
		color: var(--ink-3);
	}
	.search input {
		flex: 1;
		min-width: 0;
	}
	.hint {
		margin: 0.4rem 0;
		font-size: 0.8rem;
		color: var(--ink-3);
	}
	.grid {
		list-style: none;
		margin: 0;
		padding: 0.1rem;
		display: grid;
		grid-template-columns: repeat(8, 1fr);
		gap: 0.2rem;
		max-height: 15rem;
		overflow-y: auto;
	}
	.grid li {
		display: grid;
		place-items: center;
		aspect-ratio: 1;
		border-radius: var(--radius-sm);
		border: 1px solid transparent;
		cursor: pointer;
		color: var(--pick-color, var(--ink-2));
	}
	.grid li.active {
		background: var(--accent-soft, color-mix(in srgb, var(--accent) 14%, transparent));
		border-color: var(--accent);
	}
	.grid li.selected {
		background: color-mix(in srgb, var(--accent) 22%, transparent);
		border-color: var(--accent);
		box-shadow: inset 0 0 0 1px var(--accent);
	}
	.more {
		margin-top: 0.4rem;
		width: 100%;
	}
	@media (max-width: 40rem) {
		/* a sheet along the bottom of the screen, so it never runs off the side */
		.panel {
			position: fixed;
			top: auto;
			left: 0.75rem;
			right: 0.75rem;
			bottom: 0.75rem;
			width: auto;
		}
		.grid {
			grid-template-columns: repeat(6, 1fr);
			max-height: 45vh;
		}
	}
</style>
