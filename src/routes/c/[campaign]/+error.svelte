<script lang="ts">
	import { page } from '$app/state';
	import DefaultError from '#lib/components/DefaultError.svelte';
	import NotFoundScene from '#lib/components/scene/NotFoundScene.svelte';
	import { accentVars } from '#lib/color';
	import { defaultNotFoundAppearance, notFoundHref, type NotFoundLook } from '#lib/not-found-look';
	import { memberSceneImage } from '#lib/scene-image';

	// Errors inside a campaign. A 404 gets the campaign's 404 page (404 Page
	// Builder; the default design when nothing is saved). The campaign layout
	// loaded, so the visitor is a signed-in member of it: its branding and
	// artwork are theirs to see. Everything else (and an unknown campaign, which
	// fails in the layout and reaches the root error page) keeps the app's
	// default error page.
	const d = $derived(page.data as Partial<App.PageData> & Record<string, any>);
	const look = $derived.by((): NotFoundLook | null => {
		if (page.status !== 404 || !d.campaign) return null;
		const appearance = d.notFound ?? defaultNotFoundAppearance();
		return {
			appearance,
			imageUrl: memberSceneImage(appearance, d.theme.banner, d.campaign.cover, `/c/${d.campaign.slug}/theme-assets`),
			href: notFoundHref(appearance.buttonTarget, d.campaign.slug, true)
		};
	});
</script>

<svelte:head>
	{#if look}<title>404 · {d.campaign.name}</title>{/if}
</svelte:head>

{#if look}
	<div class="themed" style={accentVars(d.campaign.accent)}>
		<NotFoundScene {look} />
	</div>
{:else}
	<DefaultError status={page.status} message={page.error?.message} />
{/if}

