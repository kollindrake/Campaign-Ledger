<script lang="ts">
	let {
		name,
		tagline,
		intro,
		title,
		compact = false,
		showTitle = true
	}: { name: string; tagline: string; intro: string; title: string; compact?: boolean; showTitle?: boolean } = $props();
</script>

<!-- With a banner, the banner carries the campaign name and tagline. -->
<section class="intro" class:compact aria-labelledby="campaign-title">
	<p class="kicker">{title}</p>
	{#if showTitle}
		<h1 id="campaign-title">{name}</h1>
		<p class="tagline">{tagline}</p>
	{/if}
	<p class="lore">{intro}</p>
</section>

<style>
	.intro {
		display: flex;
		flex-direction: column;
		gap: 0.4rem;
		padding: 0.25rem 0 1.25rem;
		border-bottom: var(--border-w, 1px) solid var(--rule);
	}
	h1 {
		font-size: calc(clamp(2rem, 4vw, 2.85rem) * var(--heading-scale, 1));
		color: var(--heading, var(--ink));
	}
	.tagline {
		font-family: var(--font-display);
		font-style: italic;
		font-size: 1.15rem;
		color: var(--accent);
	}
	.lore {
		margin-top: 0.4rem;
		color: var(--ink-2);
	}
	.compact {
		padding-bottom: 0.9rem;
	}
	.compact h1 {
		font-size: calc(clamp(1.75rem, 3vw, 2.25rem) * var(--heading-scale, 1));
	}
	.compact .lore {
		font-size: 1rem;
	}
</style>
