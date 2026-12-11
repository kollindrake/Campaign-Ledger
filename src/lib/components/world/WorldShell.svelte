<script lang="ts">
	import type { Snippet } from 'svelte';
	import { page } from '$app/state';
	import Icon from '../Icon.svelte';
	import SiteBranding from '../SiteBranding.svelte';

	// Frame for the knowledge-base tools that are not campaign settings yet
	// (/admin/worlds/:id: templates, relationship types, page settings).
	// Plain Ledger styling: world websites get their own themes in a later
	// phase (see docs/architecture/world-architecture.md, Phase 5).
	let {
		title = null,
		world = null,
		admin = false,
		canAdmin = false,
		home = '/',
		viewer,
		viewers,
		children
	}: {
		/** page title; leave out when the page sets its own */
		title?: string | null;
		world?: { id: string; slug: string; name: string } | null;
		admin?: boolean;
		canAdmin?: boolean;
		/** the campaign's address */
		home?: string;
		viewer: { id: string; name: string };
		viewers: { id: string; name: string }[];
		children: Snippet;
	} = $props();
</script>

<svelte:head>{#if title}<title>{title} · Campaign Ledger</title>{/if}</svelte:head>

<div class="world-frame">
<a class="skip-link" href="#main">Skip to content</a>
<header class="topbar">
	<nav class="crumbs" aria-label="Site">
		<a class="brand" href={home}><Icon name="house" size="md" /> {world?.name ?? 'Campaign'}</a>
		{#if admin}<span aria-hidden="true">/</span><a href="{home}/configuration">Campaign Settings</a>{/if}
	</nav>
	<div class="right">
		<form method="POST" action="/viewer" class="viewer">
			<label for="world-viewer" class="kicker">Viewing as</label>
			<select id="world-viewer" name="viewer" onchange={(e) => e.currentTarget.form?.requestSubmit()}>
				{#each viewers as v (v.id)}<option value={v.id} selected={v.id === viewer.id}>{v.name}</option>{/each}
			</select>
			<input type="hidden" name="from" value={page.url.pathname} />
			<noscript><button class="btn">Switch</button></noscript>
		</form>
	</div>
</header>
<main id="main" class="world-main">
	{@render children()}
</main>
<SiteBranding />
</div>

<style>
	.topbar {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem 1rem;
		padding: 0.6rem clamp(1rem, 3vw, 2rem);
		border-bottom: 1px solid var(--rule);
		background: var(--surface);
	}
	.crumbs {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.4rem;
		min-width: 0;
		font-weight: 700;
	}
	.crumbs a {
		color: var(--ink);
		text-decoration: none;
	}
	.crumbs a:hover {
		text-decoration: underline;
	}
	.brand {
		display: inline-flex;
		align-items: center;
		gap: 0.35rem;
		font-family: var(--font-display);
	}
	.right {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.5rem;
	}
	.viewer {
		display: flex;
		align-items: center;
		gap: 0.4rem;
	}
	.viewer select {
		min-height: 2.2rem;
		max-width: 12rem;
		border-radius: 6px;
		border: 1px solid var(--rule-strong);
		background: var(--surface);
		color: var(--ink);
	}
	/* a column as tall as the window, so the signature sits at its foot */
	.world-frame {
		min-height: 100vh;
		min-height: 100dvh;
		display: flex;
		flex-direction: column;
	}
	.world-main {
		flex: 1 0 auto;
		width: 100%;
		max-width: 72rem;
		margin: 0 auto;
		padding: clamp(1rem, 3vw, 2rem);
	}
</style>
