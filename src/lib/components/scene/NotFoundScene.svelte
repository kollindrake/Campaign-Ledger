<script lang="ts">
	import PageScene from './PageScene.svelte';
	import type { NotFoundLook } from '#lib/not-found-look';

	// The campaign 404 page: the shared page scene with "404", the heading, the
	// message and one button. The live 404 and the 404 Page Builder's previews
	// both draw it.
	let { look, preview = false }: { look: NotFoundLook; preview?: boolean } = $props();
	const a = $derived(look.appearance);
</script>

<PageScene class="not-found-scene" settings={a} imageUrl={look.imageUrl} labelledby="nf-h" {preview}>
	<p class="code">404</p>
	<h1 id="nf-h">{a.heading}</h1>
	<p class="msg">{a.message}</p>
	<a class="btn primary go" href={look.href} tabindex={preview ? -1 : undefined}>{a.buttonLabel}</a>
</PageScene>

<style>
	.code {
		margin: 0;
		font-family: var(--font-display);
		font-weight: 700;
		font-size: clamp(3rem, 10vw, 4.5rem);
		line-height: 1;
		letter-spacing: 0.02em;
		color: var(--accent);
	}
	h1 {
		margin: -0.5rem 0 0;
		font-family: var(--font-display);
		font-size: clamp(1.6rem, 5vw, 2rem);
		line-height: 1.15;
		overflow-wrap: anywhere;
	}
	.msg {
		margin: 0;
		color: var(--ink-2);
		overflow-wrap: anywhere;
	}
	.go {
		justify-content: center;
		min-height: 2.875rem;
		font-size: 1rem;
	}
	.go:focus-visible {
		outline: 3px solid var(--focus);
		outline-offset: 2px;
	}
</style>
