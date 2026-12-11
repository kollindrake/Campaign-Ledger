<script lang="ts">
	import SceneBuilder from '#lib/components/scene/SceneBuilder.svelte';
	import { defaultLoginAppearance, normalizeLoginAppearance, type LoginAppearance, type LoginLook } from '#lib/login-look';

	// Appearance → Login Page Builder: the shared scene builder plus the
	// sign-in card's surface and the branding toggles.
	let { data } = $props();
	const toLook = (a: LoginAppearance, imageUrl: string | null): LoginLook => ({ appearance: a, imageUrl, logoUrl: a.showLogo ? data.logoUrl : null, name: data.campaign.name });
</script>

<svelte:head><title>Login Page Builder · {data.campaign.name}</title></svelte:head>

<SceneBuilder
	title="Login Page Builder"
	campaignName={data.campaign.name}
	pageName="sign-in page"
	saved={data.saved}
	normalize={normalizeLoginAppearance}
	defaults={defaultLoginAppearance}
	{toLook}
	previewSrc="/c/{data.campaign.slug}/configuration/appearance/login/preview"
	previewNote="Unsaved changes show here only. The preview form never signs anyone in."
	banner={data.banner}
	slug={data.campaign.slug}
	cardHeading="Sign-in card"
>
	{#snippet cardExtra(a)}
		<fieldset class="seg">
			<legend>Surface</legend>
			<label><input type="radio" name="surface" value="solid" checked={a.surface === 'solid'} onchange={() => (a.surface = 'solid')} /> Solid</label>
			<label><input type="radio" name="surface" value="translucent" checked={a.surface === 'translucent'} onchange={() => (a.surface = 'translucent')} /> Translucent</label>
			<label><input type="radio" name="surface" value="paper" checked={a.surface === 'paper'} onchange={() => (a.surface = 'paper')} /> Paper</label>
		</fieldset>
		<p class="hint">Colours come from the Ledger theme and follow light and dark mode.</p>
	{/snippet}
	{#snippet after(a)}
		<section class="panel-body" aria-labelledby="brand-h">
			<h2 id="brand-h">Branding</h2>
			<label class="check-line"><input type="checkbox" bind:checked={a.showName} /> Show the campaign name</label>
			<label class="check-line"><input type="checkbox" bind:checked={a.showLogo} /> Show the logo</label>
			<p class="hint">
				{#if data.logoUrl}Uses the campaign logo from Appearance → Theme → Branding.{:else}No campaign logo is uploaded (Appearance → Theme → Branding), so the Campaign Ledger mark shows.{/if}
				The heading always reads “Sign in”.
			</p>
		</section>
	{/snippet}
</SceneBuilder>
