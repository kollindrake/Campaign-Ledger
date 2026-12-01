<script lang="ts">
	import { page } from '$app/state';

	// Management / Presentation / Player preview. Each option is a small form
	// post to /c/<slug>/mode, so it works before the page has loaded its scripts.
	let { slug, mode, isGm, compact = false }: { slug: string; mode: 'manage' | 'present' | 'player'; isGm: boolean; compact?: boolean } = $props();

	const options = $derived(
		[
			{ id: 'manage', label: 'Manage', hint: 'Create, edit and organise' },
			{ id: 'present', label: 'Present', hint: 'Explore the setting, no admin controls' },
			...(isGm ? [{ id: 'player', label: 'As player', hint: 'See exactly what players see' }] : [])
		] as const
	);
	const back = $derived(page.url.pathname + page.url.search);
</script>

<div class="mode-switch" class:compact role="group" aria-label="View mode">
	{#if !compact}<span class="label">View</span>{/if}
	<div class="opts">
		{#each options as o (o.id)}
			<form method="POST" action="/c/{slug}/mode">
				<input type="hidden" name="mode" value={o.id} />
				<input type="hidden" name="back" value={back} />
				<button class="opt" aria-pressed={mode === o.id} title={o.hint}>{o.label}</button>
			</form>
		{/each}
	</div>
</div>

<style>
	.mode-switch {
		display: flex;
		flex-direction: column;
		gap: 0.3rem;
	}
	.label {
		font-size: 0.6875rem;
		font-weight: 700;
		letter-spacing: 0.08em;
		text-transform: uppercase;
		color: var(--ink-3);
	}
	.opts {
		display: flex;
		padding: 2px;
		border-radius: 999px;
		background: var(--surface-2);
		border: 1px solid var(--rule);
	}
	form {
		flex: 1;
		display: flex;
	}
	.opt {
		flex: 1;
		border: 0;
		border-radius: 999px;
		padding: 0.3rem 0.55rem;
		background: transparent;
		font-size: 0.8125rem;
		font-weight: 700;
		color: var(--ink-2);
		cursor: pointer;
		white-space: nowrap;
	}
	.opt[aria-pressed='true'] {
		background: var(--surface);
		color: var(--ink);
		box-shadow: 0 1px 3px rgb(0 0 0 / 0.18);
	}
	.opt:hover:not([aria-pressed='true']) {
		color: var(--ink);
	}
	.compact .opts {
		background: color-mix(in srgb, var(--surface) 70%, transparent);
	}
</style>
