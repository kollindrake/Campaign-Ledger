<script lang="ts">
	import { APP_NAME, BRAND_MARK, BRAND_SIZES, BRAND_WORDMARK } from '#lib/branding';

	// Campaign Ledger's signature at the foot of a page: the book mark and the
	// "Campaign Ledger" wordmark, centred, at 75% opacity. Every layout puts it
	// last in a column that fills the window, so it sits at the bottom of short
	// pages and after the content of long ones. It never reads campaign
	// settings; the lettering takes the surrounding theme's text colour.
	// `onImage`: the page has background artwork behind it, so the lettering gets
	// a thin halo in the page colour to stay readable.
	let { onImage = false, class: cls = '' }: { onImage?: boolean; class?: string } = $props();

	const r = BRAND_SIZES.regular;
	const c = BRAND_SIZES.compact;
	const vars = [
		`--brand-logo-lg:${r.logo}px`,
		`--brand-gap-lg:${r.gap}px`,
		`--brand-pad-lg:${r.padY}px`,
		`--brand-logo-sm:${c.logo}px`,
		`--brand-gap-sm:${c.gap}px`,
		`--brand-pad-sm:${c.padY}px`,
		`--brand-opacity:${BRAND_SIZES.opacity}`,
		`--brand-wm-ratio:${BRAND_WORDMARK.heightRatio}`,
		`--brand-wm-aspect:${BRAND_WORDMARK.aspect}`
	].join(';');
	// explicit sizes for the first paint (no layout shift)
	const markW = Math.round((r.logo * BRAND_MARK.width) / BRAND_MARK.height);
	const wmH = r.logo * BRAND_WORDMARK.heightRatio;
	const wmW = wmH * BRAND_WORDMARK.aspect;
</script>

<footer class="site-branding {cls}" class:on-image={onImage} style={vars}>
	<span class="sig" role="img" aria-label={APP_NAME}>
		<img class="mark" src={BRAND_MARK.src} srcset={BRAND_MARK.srcset} alt="" width={markW} height={r.logo} decoding="async" draggable="false" />
		<svg class="wordmark" viewBox={BRAND_WORDMARK.viewBox} width={wmW.toFixed(2)} height={wmH.toFixed(2)} aria-hidden="true" focusable="false">
			<path d={BRAND_WORDMARK.d} />
		</svg>
	</span>
</footer>

<style>
	.site-branding {
		--brand-logo: var(--brand-logo-lg);
		--brand-gap: var(--brand-gap-lg);
		--brand-pad: var(--brand-pad-lg);
		flex: none;
		display: flex;
		justify-content: center;
		align-items: center;
		width: 100%;
		padding-block: var(--brand-pad);
		padding-inline: 0;
		margin: 0;
		/* the app's ink, as the active theme defines it (light, dark or custom) */
		color: var(--ink);
		opacity: var(--brand-opacity);
		pointer-events: none;
		user-select: none;
	}
	.sig {
		display: inline-flex;
		align-items: center;
		gap: var(--brand-gap);
		max-width: 100%;
	}
	.mark {
		display: block;
		flex: none;
		height: var(--brand-logo);
		width: auto;
	}
	.wordmark {
		display: block;
		flex: 0 1 auto;
		min-width: 0;
		height: calc(var(--brand-logo) * var(--brand-wm-ratio));
		width: calc(var(--brand-logo) * var(--brand-wm-ratio) * var(--brand-wm-aspect));
		max-width: 100%;
		fill: currentColor;
		/* campaign fonts and custom CSS never reach the lettering: it is a shape, not text */
		overflow: visible;
	}
	.on-image .wordmark {
		filter: drop-shadow(0 0 1px var(--paper)) drop-shadow(0 0 3px var(--paper));
	}
	/* phones: the compact sizes */
	@media (max-width: 640px) {
		.site-branding {
			--brand-logo: var(--brand-logo-sm);
			--brand-gap: var(--brand-gap-sm);
			--brand-pad: var(--brand-pad-sm);
		}
	}
	@media (forced-colors: active) {
		.wordmark {
			fill: CanvasText;
		}
	}
	@media print {
		.site-branding {
			opacity: 1;
		}
	}
</style>
