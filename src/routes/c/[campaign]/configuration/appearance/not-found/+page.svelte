<script lang="ts">
	import SceneBuilder from '#lib/components/scene/SceneBuilder.svelte';
	import { BUTTON_MAX, HEADING_MAX, MESSAGE_MAX, NOT_FOUND_TARGETS, defaultNotFoundAppearance, normalizeNotFoundAppearance, notFoundHref, type NotFoundAppearance, type NotFoundLook } from '#lib/not-found-look';

	// Appearance → 404 Page Builder: the shared scene builder plus the words
	// and the primary button.
	let { data } = $props();
	const toLook = (a: NotFoundAppearance, imageUrl: string | null): NotFoundLook => ({ appearance: a, imageUrl, href: notFoundHref(a.buttonTarget, data.campaign.slug, true) });
</script>

<svelte:head><title>404 Page Builder · {data.campaign.name}</title></svelte:head>

<SceneBuilder
	title="404 Page Builder"
	campaignName={data.campaign.name}
	pageName="404 page"
	saved={data.saved}
	normalize={normalizeNotFoundAppearance}
	defaults={defaultNotFoundAppearance}
	{toLook}
	previewSrc="/c/{data.campaign.slug}/configuration/appearance/not-found/preview"
	previewNote="Unsaved changes show here only. Shown for addresses in this campaign that don’t exist, and for entries that are missing or not shared."
	banner={data.banner}
	slug={data.campaign.slug}
>
	{#snippet before(a)}
		<section class="panel-body" aria-labelledby="words-h">
			<h2 id="words-h">Heading and message</h2>
			<p class="hint">“404” always shows above the heading.</p>
			<div class="field">
				<label for="nf-heading">Heading</label>
				<input id="nf-heading" type="text" maxlength={HEADING_MAX} bind:value={a.heading} />
			</div>
			<div class="field">
				<label for="nf-message">Message</label>
				<textarea id="nf-message" rows="3" maxlength={MESSAGE_MAX} bind:value={a.message}></textarea>
			</div>
		</section>
		<section class="panel-body" aria-labelledby="btn-h">
			<h2 id="btn-h">Primary button</h2>
			<div class="field">
				<label for="nf-label">Label</label>
				<input id="nf-label" type="text" maxlength={BUTTON_MAX} bind:value={a.buttonLabel} />
			</div>
			<div class="field">
				<label for="nf-target">Goes to</label>
				<select id="nf-target" value={a.buttonTarget} onchange={(e) => (a.buttonTarget = (e.currentTarget as HTMLSelectElement).value as NotFoundAppearance['buttonTarget'])}>
					{#each NOT_FOUND_TARGETS as t (t.id)}<option value={t.id}>{t.label}</option>{/each}
				</select>
			</div>
			<p class="hint">Only signed-in members of this campaign see its 404 page, so every choice opens for them. Sign In sends anyone already signed in straight back to the campaign.</p>
		</section>
	{/snippet}
</SceneBuilder>
