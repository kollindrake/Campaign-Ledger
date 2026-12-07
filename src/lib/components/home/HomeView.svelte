<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';
	import type { HomepageView, ResolvedBlock } from '#lib/home/view';
	import type { SceneArt } from '#lib/types';
	import { onMount } from 'svelte';
	import HomeBlock from './HomeBlock.svelte';

	// The World Presentation homepage: rows of columns of blocks. Collapsed
	// blocks are remembered per browser. In the builder's preview (editable)
	// each block gets an Edit button that selects it in the builder.
	let { home, cover, slug, editable = false }: { home: HomepageView; cover: SceneArt; slug: string; editable?: boolean } = $props();

	const BARE = new Set(['banner', 'campaignHeader', 'heading', 'divider', 'quote', 'logo', 'image']);
	const key = $derived(`ledger:home-collapsed:${slug}`);
	let collapsed = $state<Record<string, boolean>>({});
	onMount(() => {
		try {
			collapsed = JSON.parse(localStorage.getItem(key) ?? '{}');
		} catch {
			collapsed = {};
		}
	});
	const isCollapsed = (b: ResolvedBlock) => b.collapsible && (collapsed[b.id] ?? b.startCollapsed);
	function toggle(b: ResolvedBlock) {
		collapsed = { ...collapsed, [b.id]: !isCollapsed(b) };
		try {
			localStorage.setItem(key, JSON.stringify(collapsed));
		} catch {
			/* storage unavailable */
		}
	}
	function select(id: string) {
		window.parent?.postMessage({ type: 'ledger-homepage-select', id }, location.origin);
	}
	const firstIsBleed = $derived(home.rows[0]?.bleed ?? false);
	const hasTitle = $derived(home.rows.some((r) => r.columns.some((c) => c.blocks.some((b) => b.type === 'banner' || b.type === 'campaignHeader'))));
</script>

{#snippet blockSection(b: ResolvedBlock, bleed: boolean)}
	{@const bare = (BARE.has(b.type) || b.type === 'columns') && !b.collapsible}
	{@const closed = isCollapsed(b)}
	<section
		id={b.id}
		class="ledger-home-block block on-{b.showOn}"
		class:panel={!bare}
		class:ledger-card={!bare}
		class:bare
		class:editable
		data-block={b.type}
		aria-labelledby={b.showTitle || b.collapsible ? `${b.id}-h` : undefined}
		aria-label={b.showTitle || b.collapsible ? undefined : b.title}
	>
		{#if editable}
			<button class="edit-btn" onclick={() => select(b.id)} aria-label="Edit {b.title}"><Icon name="pencil" size="sm" /> Edit</button>
		{/if}
		{#if b.showTitle || b.collapsible}
			<div class="block-head">
				<h2 id="{b.id}-h" class="ledger-section-title block-title">
					{#if b.collapsible}
						<button class="collapse" aria-expanded={!closed} aria-controls="{b.id}-body" onclick={() => toggle(b)}>
							<span class="chev" class:open={!closed}><Icon name="chevron-right" size="md" /></span>{b.title}
						</button>
					{:else}{b.title}{/if}
				</h2>
				{#if b.gmOnly}<span class="chip gm gm-marker">GM only</span>{/if}
			</div>
		{:else if b.gmOnly}
			<span class="chip gm gm-marker floating">GM only</span>
		{/if}
		<div class="block-body" id="{b.id}-body" hidden={closed}>
			{#if b.view.type === 'columns'}
			<div class="nest-wrap"><div class="nested gap-{b.view.gap}" data-columns={b.view.widths.length} style="--cols:{b.view.widths.map((w) => `minmax(0, ${w}fr)`).join(' ')}">
				{#each b.view.columns as nc (nc.id)}
					<div class="col">
						{#each nc.blocks as child (child.id)}{@render blockSection(child, false)}{/each}
						{#if !nc.blocks.length && editable}<p class="empty-col">Empty column</p>{/if}
					</div>
				{/each}
			</div></div>
		{:else}
			<HomeBlock block={b} {cover} {bleed} />
		{/if}
		</div>
	</section>
{/snippet}

{#if !hasTitle}<h1 class="visually-hidden">Campaign home</h1>{/if}

<div class="ledger-home home w-{home.width} sp-{home.spacing}" class:first-bleed={firstIsBleed}>
	{#each home.rows as row (row.id)}
		<div
			class="ledger-home-row row gap-{row.gap} space-{row.space} align-{row.align}"
			class:is-bleed={row.bleed}
			data-columns={row.columns.length}
			style="--cols:{row.widths.map((w) => `minmax(0, ${w}fr)`).join(' ')}"
		>
			{#if row.gmOnly}<span class="chip gm gm-marker row-flag">GM-only row</span>{/if}
			{#each row.columns as col (col.id)}
				<div class="col">
					{#each col.blocks as b (b.id)}{@render blockSection(b, row.bleed && row.columns.length === 1)}{/each}
					{#if !col.blocks.length && editable}<p class="empty-col">Empty column</p>{/if}
				</div>
			{/each}
		</div>
	{/each}
	{#if !home.rows.length}
		<p class="empty">This homepage has no sections yet.</p>
	{/if}
</div>

<style>
	.home {
		--row-space: calc(1.75rem * var(--space, 1));
		display: flex;
		flex-direction: column;
		margin: 0 auto;
	}
	.w-container {
		max-width: min(var(--content-w, 72rem), 72rem);
	}
	.w-wide {
		max-width: var(--content-w, 92rem);
	}
	.w-full {
		max-width: none;
	}
	.sp-compact {
		--row-space: calc(1rem * var(--space, 1));
	}
	.sp-airy {
		--row-space: calc(2.75rem * var(--space, 1));
	}
	.row {
		position: relative;
		display: grid;
		grid-template-columns: var(--cols);
		gap: calc(1.5rem * var(--space, 1));
		margin-top: var(--row-space);
	}
	.row:first-child {
		margin-top: 0;
	}
	.space-none {
		margin-top: 0;
	}
	.space-small {
		margin-top: calc(var(--row-space) * 0.5);
	}
	.space-large {
		margin-top: calc(var(--row-space) * 1.6);
	}
	/* Nested columns stack when the column holding them gets narrow. */
	.nest-wrap {
		container-type: inline-size;
	}
	.nested {
		display: grid;
		grid-template-columns: var(--cols);
		gap: calc(1.5rem * var(--space, 1));
	}
	@container (max-width: 620px) {
		.nested[data-columns='3'],
		.nested[data-columns='4'] {
			grid-template-columns: repeat(2, minmax(0, 1fr));
		}
	}
	@container (max-width: 420px) {
		.nested {
			grid-template-columns: minmax(0, 1fr);
		}
	}
	.gap-none {
		gap: 0;
	}
	.gap-small {
		gap: calc(0.75rem * var(--space, 1));
	}
	.gap-large {
		gap: calc(2.5rem * var(--space, 1));
	}
	.align-stretch .col {
		height: 100%;
	}
	.align-stretch .col > .block:last-child {
		flex: 1;
	}
	.align-center {
		align-items: center;
	}
	/* Edge to edge: the main column is a size container, so 100cqw is its
	   content width whatever the homepage's own max-width is. */
	.is-bleed {
		width: calc(100cqw + 2 * var(--main-pad-x, 2rem));
		margin-left: calc(50% - 50cqw - var(--main-pad-x, 2rem));
	}
	.first-bleed > .row:first-child {
		margin-top: calc(-1 * var(--main-pad-top, 2rem));
	}
	.col {
		display: flex;
		flex-direction: column;
		gap: calc(1.25rem * var(--space, 1));
		min-width: 0;
	}
	.block {
		position: relative;
		container: block / inline-size;
		min-width: 0;
	}
	.block.panel {
		padding: calc(1.1rem * var(--space, 1)) calc(1.25rem * var(--space, 1));
	}
	.block-head {
		display: flex;
		align-items: center;
		gap: 0.6rem;
		justify-content: space-between;
		margin-bottom: 0.85rem;
		padding-bottom: 0.5rem;
		border-bottom: 2px solid var(--accent-rule);
	}
	.block-title {
		font-size: calc(1.3rem * var(--heading-scale, 1));
	}
	.collapse {
		display: inline-flex;
		align-items: center;
		gap: 0.3rem;
		padding: 0;
		border: 0;
		background: none;
		font: inherit;
		color: inherit;
		cursor: pointer;
		text-align: left;
	}
	.chev {
		display: grid;
		transition: transform 0.15s;
		color: var(--ink-3);
	}
	.chev.open {
		transform: rotate(90deg);
	}
	.floating {
		position: absolute;
		top: 0.5rem;
		right: 0.5rem;
		z-index: 2;
	}
	.row-flag {
		position: absolute;
		top: -1.4rem;
		left: 0;
	}
	.edit-btn {
		position: absolute;
		top: 0.4rem;
		right: 0.4rem;
		z-index: 5;
		display: inline-flex;
		align-items: center;
		gap: 0.25rem;
		padding: 0.25rem 0.55rem;
		border-radius: 999px;
		border: 0;
		background: #1d1a16;
		color: #fff;
		font: 700 0.75rem/1.4 'Atkinson Hyperlegible', system-ui, sans-serif;
		cursor: pointer;
		opacity: 0;
		transition: opacity 0.15s;
	}
	.editable:hover {
		outline: 2px dashed color-mix(in srgb, #0b57d0 60%, transparent);
		outline-offset: 3px;
	}
	.editable:hover .edit-btn,
	.edit-btn:focus-visible {
		opacity: 1;
	}
	.empty-col {
		padding: 1.5rem;
		border: 2px dashed var(--rule-strong);
		border-radius: var(--radius-sm);
		color: var(--ink-3);
		text-align: center;
	}
	@media (max-width: 1050px) {
		.row[data-columns='3'],
		.row[data-columns='4'] {
			grid-template-columns: repeat(2, minmax(0, 1fr));
		}
	}
	@media (max-width: 760px) {
		.row {
			grid-template-columns: minmax(0, 1fr) !important;
		}
		.on-desktop {
			display: none;
		}
		.block.panel {
			padding: 0.95rem 1rem;
		}
	}
	@media (min-width: 761px) {
		.on-mobile {
			display: none;
		}
	}
</style>
