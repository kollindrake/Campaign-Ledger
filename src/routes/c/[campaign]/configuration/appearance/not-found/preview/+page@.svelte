<script lang="ts">
	import { onMount } from 'svelte';
	import NotFoundScene from '#lib/components/scene/NotFoundScene.svelte';
	import { accentVars } from '#lib/color';
	import { defaultNotFoundAppearance, normalizeNotFoundAppearance, notFoundHref, type NotFoundLook } from '#lib/not-found-look';

	let { data } = $props();
	const initial = (): NotFoundLook => ({ appearance: defaultNotFoundAppearance(), imageUrl: null, href: `/c/${data.slug}` });
	let look = $state<NotFoundLook>(initial());
	let ready = $state(false);

	// Only URLs the builder can show are accepted: this campaign's theme assets and generated cover art.
	const safeUrl = (u: unknown) => (typeof u === 'string' && (/^\/c\/[^/]+\/theme-assets\/[a-f0-9]{16,64}\.(png|jpe?g|webp|gif)$/.test(u) || u.startsWith('data:image/svg+xml;')) ? u : null);

	onMount(() => {
		const onMessage = (e: MessageEvent) => {
			if (e.origin !== location.origin || e.source !== window.parent || e.data?.type !== 'ledger-scene-preview') return;
			const appearance = normalizeNotFoundAppearance(e.data.look?.appearance);
			look = { appearance, imageUrl: safeUrl(e.data.look?.imageUrl), href: notFoundHref(appearance.buttonTarget, data.slug, true) };
			ready = true;
		};
		window.addEventListener('message', onMessage);
		window.parent?.postMessage({ type: 'ledger-scene-preview-ready' }, location.origin);
		return () => window.removeEventListener('message', onMessage);
	});
</script>

<svelte:head><title>404 preview</title><meta name="robots" content="noindex" /></svelte:head>

<div class="preview-root themed" class:ready style={accentVars(data.accent)} inert>
	<NotFoundScene {look} preview />
</div>

<style>
	.preview-root {
		visibility: hidden;
	}
	.preview-root.ready {
		visibility: visible;
	}
</style>
