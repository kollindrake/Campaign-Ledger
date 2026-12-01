<script lang="ts">
	let { name, tagline, intro, title, compact = false }: { name: string; tagline: string; intro: string; title: string; compact?: boolean } = $props();
</script>

<section class="intro" class:compact aria-labelledby="campaign-title">
	<p class="kicker">{title}</p>
	<h1 id="campaign-title">{name}</h1>
	<p class="tagline">{tagline}</p>
	<p class="lore">{intro}</p>
</section>

<style>
	.intro {
		display: flex;
		flex-direction: column;
		gap: 0.4rem;
		padding: 0.25rem 0 1.25rem;
		border-bottom: 1px solid var(--rule);
	}
	h1 {
		font-size: clamp(2rem, 4vw, 2.85rem);
		color: var(--ink);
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
		font-size: clamp(1.75rem, 3vw, 2.25rem);
	}
	.compact .lore {
		font-size: 1rem;
	}
</style>
