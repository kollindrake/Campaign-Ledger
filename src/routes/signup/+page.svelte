<script lang="ts">
	import { enhance } from '$app/forms';
	import ActorIdHelp from '#lib/components/character/ActorIdHelp.svelte';
	import MockNotice from '#lib/components/character/MockNotice.svelte';

	// Outside every campaign: plain Ledger styling, never a campaign theme.
	let { data, form } = $props();
	const v = $derived(form?.values ?? { name: '', handle: '', code: '', actorId: '' });
	const errors = $derived<Record<string, string>>(form && 'errors' in form ? (form.errors ?? {}) : {});
	const claim = $derived(form && 'claim' in form ? form.claim : null);
	const claimErr = $derived(claim && !claim.ok ? claim : null);
	let busy = $state(false);
</script>

<svelte:head><title>Player signup · Campaign Ledger</title></svelte:head>

<main class="wrap">
	<p class="brand">Campaign Ledger</p>
	<MockNotice text="Sample signup for review. No account is created and Foundry is not contacted.">
		<span>Try <code>{data.sample.valid.code}</code> with <code>{data.sample.valid.actorId}</code>.</span>
	</MockNotice>

	{#if form && 'created' in form && form.created}
		<section class="card" role="status">
			<h1>Welcome, {form.created.name}</h1>
			<p>Your account is linked to <strong>{form.created.character}</strong> in <strong>{form.created.campaign}</strong>. We're fetching the character sheet from Foundry now.</p>
			<p class="muted">(Sample result: nothing was saved.)</p>
			<a class="btn primary" href="/">Go to the campaign</a>
		</section>
	{:else}
		<h1>Join your campaign</h1>
		<p class="lead">You need an invitation code from your GM and the Actor ID of your character in Foundry VTT.</p>

		<form
			method="POST"
			class="card"
			use:enhance={() => {
				busy = true;
				return async ({ update }) => {
					await update({ reset: false });
					busy = false;
				};
			}}
		>
			<fieldset>
				<legend>Your account</legend>
				<div class="field">
					<label for="name">Display name</label>
					<input id="name" name="name" value={v.name} autocomplete="name" aria-invalid={!!errors.name} aria-describedby={errors.name ? 'e-name' : undefined} />
					{#if errors.name}<p class="error" id="e-name">{errors.name}</p>{/if}
				</div>
				<div class="field">
					<label for="handle">Username</label>
					<input id="handle" name="handle" value={v.handle} autocomplete="username" aria-invalid={!!errors.handle} aria-describedby={errors.handle ? 'e-handle' : undefined} />
					{#if errors.handle}<p class="error" id="e-handle">{errors.handle}</p>{/if}
				</div>
				<div class="field">
					<label for="password">Password</label>
					<input id="password" name="password" type="password" autocomplete="new-password" aria-invalid={!!errors.password} aria-describedby={errors.password ? 'e-password' : 'h-password'} />
					{#if errors.password}<p class="error" id="e-password">{errors.password}</p>{:else}<p class="hint" id="h-password">At least 10 characters.</p>{/if}
				</div>
			</fieldset>

			<fieldset>
				<legend>Your campaign and character</legend>
				<div class="field">
					<label for="code">Invitation code</label>
					<input id="code" name="code" class="mono" value={v.code} autocomplete="off" spellcheck="false" aria-invalid={claimErr?.field === 'code'} aria-describedby={claimErr?.field === 'code' ? 'e-claim' : 'h-code'} />
					<p class="hint" id="h-code">Your GM creates it in the Ledger. It names the campaign and is single-use.</p>
				</div>
				<div class="field">
					<label for="actorId">Foundry Actor ID</label>
					<input id="actorId" name="actorId" class="mono" value={v.actorId} autocomplete="off" spellcheck="false" placeholder="e.g. Hq3vL8nA0eYt6WbM" aria-invalid={claimErr?.field === 'actorId'} aria-describedby={claimErr?.field === 'actorId' ? 'e-claim' : undefined} />
					<ActorIdHelp />
				</div>
				{#if claimErr}<p class="error box {claimErr.kind}" id="e-claim" role="alert">{claimErr.message}</p>{/if}
			</fieldset>

			<button class="btn primary" disabled={busy}>{busy ? 'Checking with Foundry…' : 'Create account'}</button>
		</form>
		<p class="muted">The Actor ID only points at a character. Access comes from the invitation, so entering someone else's ID won't show you their sheet.</p>
	{/if}
</main>

<style>
	.wrap {
		max-width: 34rem;
		margin: 0 auto;
		padding: 2rem 1rem 4rem;
		display: flex;
		flex-direction: column;
		gap: 1rem;
	}
	.brand {
		font-family: var(--font-display);
		font-weight: 600;
		font-size: 1.1rem;
		color: var(--accent);
	}
	h1 {
		font-size: clamp(1.8rem, 5vw, 2.3rem);
	}
	.lead,
	.muted {
		color: var(--ink-2);
	}
	.muted {
		font-size: 0.875rem;
	}
	.card {
		display: flex;
		flex-direction: column;
		gap: 1.1rem;
		padding: 1.2rem;
		background: var(--surface);
		border: 1px solid var(--rule);
		border-radius: var(--radius);
		box-shadow: var(--shadow);
	}
	fieldset {
		border: 0;
		padding: 0;
		margin: 0;
		display: flex;
		flex-direction: column;
		gap: 0.85rem;
	}
	legend {
		font-family: var(--font-display);
		font-weight: 600;
		font-size: 1.15rem;
		margin-bottom: 0.6rem;
	}
	.field {
		display: flex;
		flex-direction: column;
		gap: 0.3rem;
	}
	label {
		font-weight: 700;
	}
	input {
		padding: 0.55rem 0.65rem;
		border: 1px solid var(--rule-strong);
		border-radius: var(--radius-sm);
		background: var(--paper);
	}
	.mono {
		font-family: ui-monospace, 'Cascadia Mono', Menlo, monospace;
	}
	input[aria-invalid='true'] {
		border-color: var(--hidden);
		box-shadow: 0 0 0 1px var(--hidden);
	}
	.hint {
		font-size: 0.8125rem;
		color: var(--ink-3);
	}
	.error {
		font-size: 0.875rem;
		color: var(--hidden);
		font-weight: 700;
	}
	.error.box {
		color: var(--ink);
		font-weight: 400;
		padding: 0.6rem 0.8rem;
		border-radius: var(--radius-sm);
		background: color-mix(in srgb, var(--hidden) 10%, var(--surface));
		border-left: 4px solid var(--hidden);
	}
	.error.box.unavailable {
		background: color-mix(in srgb, #b7791f 12%, var(--surface));
		border-left-color: #b7791f;
	}
	.btn.primary {
		align-self: flex-start;
	}
</style>
