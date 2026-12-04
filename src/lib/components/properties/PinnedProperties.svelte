<script lang="ts">
	import Icon from '../Icon.svelte';
	import SectionHeading from '../SectionHeading.svelte';
	import PropertyValue from './PropertyValue.svelte';
	import type { PropView } from './types';

	// Pinned properties in the entry's sidebar, editable in place when the viewer may.
	let { pinned, editable, gm }: { pinned: PropView[]; editable: boolean; gm: boolean } = $props();
</script>

<section aria-labelledby="pinned-h" class="pinned">
	<SectionHeading id="pinned-h" level={3} title="At a glance" count={pinned.length} />
	<dl>
		{#each pinned as p (p.id)}
			<div>
				<dt>{#if p.icon}<Icon name={p.icon} size={14} />{/if}{p.name}{#if p.gmOnly}<span class="chip gm">GM</span>{/if}</dt>
				<dd><PropertyValue {p} editable={editable && (gm || !['paragraph', 'entry'].includes(p.type))} compact /></dd>
			</div>
		{/each}
	</dl>
</section>

<style>
	dl {
		margin: 0;
	}
	dl div {
		display: flex;
		justify-content: space-between;
		align-items: center;
		gap: 0.75rem;
		padding: 0.4rem 0;
		border-bottom: var(--border-w, 1px) solid var(--rule);
	}
	dt {
		display: inline-flex;
		align-items: center;
		gap: 0.35rem;
		font-size: 0.8rem;
		font-weight: 700;
		letter-spacing: 0.05em;
		text-transform: uppercase;
		color: var(--ink-3);
	}
	dd {
		margin: 0;
		text-align: right;
	}
	.chip {
		font-size: 0.65rem;
	}
</style>
