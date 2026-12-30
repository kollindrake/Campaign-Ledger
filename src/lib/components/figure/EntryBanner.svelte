<script lang="ts">
	import Art from '#lib/components/Art.svelte';
	import { THUMB_WIDTHS, uploadUrl } from '#lib/entry-figure';
	import type { EntryBanner, SceneArt, ThemeBanner } from '#lib/types';

	// The wide banner at the top of an entry's page. Decoration: the page's
	// heading below it carries the name for screen readers.
	let {
		banner,
		name,
		slug,
		art = null,
		campaignBanner,
		cover,
		previewSrc = null,
		preview = false
	}: {
		banner: EntryBanner;
		name: string;
		/** campaign slug; empty on the public site */
		slug: string;
		/** the entry's own generated landscape, used when it has no banner image */
		art?: SceneArt | null;
		/** the campaign's banner artwork, used when the entry has neither */
		campaignBanner: ThemeBanner;
		cover: SceneArt | null;
		/** a local file (object URL) shown instead of the stored image */
		previewSrc?: string | null;
		/** inside the editor: does not reach for the page's edges */
		preview?: boolean;
	} = $props();

	const shared = $derived(!banner.image && !previewSrc && !art && campaignBanner.source === 'upload' ? campaignBanner : null);
	const file = $derived(banner.image ?? shared?.image ?? null);
	const src = $derived(previewSrc ?? (file ? uploadUrl(slug, file, 1600) : null));
	const srcset = $derived(!previewSrc && file ? THUMB_WIDTHS.filter((w) => w >= 640).map((w) => `${uploadUrl(slug, file, w)} ${w}w`).join(', ') : undefined);
	const position = $derived(shared ? `${shared.focusX}% ${shared.focusY}%` : `${banner.focusX}% ${banner.focusY}%`);
	const scene = $derived(art ?? cover);
	let broken = $state<string | null>(null);
</script>

<div class="ledger-entry-banner eb h-{banner.height}" class:preview aria-hidden="true">
	{#if src && broken !== src}
		<img {src} {srcset} sizes="100vw" alt="" decoding="async" fetchpriority="high" style:object-position={position} onerror={() => (broken = src)} />
	{:else if scene}
		<Art art={scene} class="eb-art" />
	{/if}
	{#if banner.showName}
		<span class="shade"></span>
		<span class="ledger-entry-banner-name name" style="--len:{Math.max(name.length, 6)}">{name}</span>
	{/if}
</div>

<style>
	.eb {
		--eb-h: 18rem;
		position: relative;
		display: flex;
		align-items: flex-end;
		justify-content: center;
		height: var(--eb-h);
		margin: calc(-1 * var(--main-pad-top, 0px)) calc(-1 * var(--main-pad-x, 0px)) 1.25rem;
		overflow: hidden;
		background: #050505;
		container-type: inline-size;
		isolation: isolate;
	}
	.h-short {
		--eb-h: 11rem;
	}
	.h-tall {
		--eb-h: 26rem;
	}
	img,
	.eb > :global(.eb-art),
	.shade {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
	}
	img {
		object-fit: cover;
	}
	.shade {
		background: linear-gradient(to top, rgb(0 0 0 / 0.72), rgb(0 0 0 / 0.3) 45%, transparent 80%);
	}
	/* one line where the name fits, smaller for longer names */
	.name {
		position: relative;
		max-width: 100%;
		padding: 0 4cqw clamp(0.75rem, 2.5cqw, 1.75rem);
		font-family: var(--font-display);
		font-weight: 700;
		font-size: clamp(1.35rem, calc(92cqw / (var(--len) * 0.95)), 5rem);
		line-height: 1.1;
		letter-spacing: 0.2em;
		/* the last letter's spacing would push the name off centre */
		text-indent: 0.2em;
		text-transform: uppercase;
		text-align: center;
		text-wrap: balance;
		overflow-wrap: anywhere;
		color: transparent;
		background: linear-gradient(to bottom, #fff 25%, #b9b9b9 95%);
		-webkit-background-clip: text;
		background-clip: text;
		filter: drop-shadow(0 2px 6px rgb(0 0 0 / 0.75));
	}
	.preview {
		--eb-h: 9rem;
		margin: 0;
		border-radius: var(--radius-sm);
	}
	.preview.h-short {
		--eb-h: 5.5rem;
	}
	.preview.h-tall {
		--eb-h: 13rem;
	}
	@media (forced-colors: active) {
		.name {
			color: CanvasText;
			background: Canvas;
		}
	}
	@media (max-width: 860px), (max-width: 960px) and (max-height: 500px) {
		.eb:not(.preview) {
			--eb-h: 11rem;
			/* a phone on its side keeps room for the text */
			height: min(var(--eb-h), 32dvh);
			margin-bottom: 1rem;
		}
		.eb.h-short:not(.preview) {
			--eb-h: 7rem;
		}
		.eb.h-tall:not(.preview) {
			--eb-h: 15rem;
		}
	}
	@media print {
		.eb {
			display: none;
		}
	}
</style>
