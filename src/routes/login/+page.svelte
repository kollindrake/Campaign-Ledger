<script lang="ts">
	import { enhance } from '$app/forms';
	import AuthPage from '#lib/components/auth/AuthPage.svelte';
	import PasswordInput from '#lib/components/auth/PasswordInput.svelte';

	let { data, form } = $props();
	let busy = $state(false);
	const notices: Record<string, string> = {
		setup: 'Campaign Owner account created. Sign in to continue.',
		activated: 'Your account is ready. Sign in with your new password.',
		reset: 'Your password was changed. Sign in with the new one.',
		signedout: 'You are signed out.',
		mfa: 'That sign-in took too long or had too many wrong codes. Sign in again.'
	};
	const notice = $derived(data.notice ? notices[data.notice] : null);
	const invalid = $derived(!!form?.error);
</script>

<AuthPage title="Sign in" campaign={data.campaign} front>
	<section class="door" aria-labelledby="signin-h">
		<header class="door-head">
			<img class="mark" src="/apple-touch-icon.png" alt="" width="44" height="44" />
			<div class="names">
				<p class="product">Campaign Ledger</p>
				<p class="campaign">{data.campaign}</p>
			</div>
		</header>
		<h1 id="signin-h">Sign in</h1>
		{#if notice && !form}<p class="notice" role="status">{notice}</p>{/if}
		<form
			method="POST"
			class="signin"
			use:enhance={() => {
				busy = true;
				return async ({ update }) => {
					await update({ reset: false });
					busy = false;
				};
			}}
		>
			<input type="hidden" name="next" value={data.next} />
			<div class="field">
				<label for="login">Username or email</label>
				<!-- svelte-ignore a11y_autofocus -->
				<input
					id="login"
					name="login"
					value={form?.values?.login ?? ''}
					autocomplete="username"
					autocapitalize="none"
					spellcheck="false"
					required
					autofocus
					aria-invalid={invalid}
					aria-describedby={invalid ? 'login-error' : undefined}
				/>
			</div>
			<div class="field">
				<label for="password">Password</label>
				<PasswordInput id="password" name="password" {invalid} describedby={invalid ? 'login-error' : undefined} />
			</div>
			{#if form?.error}<p class="error" id="login-error" role="alert">{form.error}</p>{/if}
			<button class="btn primary submit" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
		</form>
		{#if data.setupLink}
			<p class="setup"><a href="/setup">Create Campaign Owner Account</a></p>
		{/if}
	</section>
</AuthPage>

<style>
	/* The front door: one panel, centred (see AuthPage `front`). */
	.door {
		width: 100%;
		max-width: 26rem;
		display: flex;
		flex-direction: column;
		gap: 1.25rem;
		padding: clamp(1.5rem, 5vw, 2.25rem);
		background: var(--surface);
		border: 1px solid var(--rule);
		border-radius: var(--radius);
		box-shadow: var(--shadow);
	}
	.door-head {
		display: flex;
		align-items: center;
		gap: 0.75rem;
		padding-bottom: 1.25rem;
		border-bottom: 1px solid var(--rule);
	}
	.mark {
		flex: none;
		border-radius: var(--radius-sm);
		border: 1px solid var(--rule);
	}
	.names {
		min-width: 0;
	}
	.product {
		margin: 0;
		font-size: 0.75rem;
		font-weight: 700;
		letter-spacing: 0.08em;
		text-transform: uppercase;
		color: var(--ink-3);
	}
	.campaign {
		margin: 0;
		font-family: var(--font-display);
		font-weight: 600;
		font-size: 1.15rem;
		line-height: 1.25;
		color: var(--accent);
		overflow-wrap: anywhere;
	}
	h1 {
		margin: 0;
	}
	.signin {
		display: flex;
		flex-direction: column;
		gap: 1rem;
	}
	.field input,
	.field :global(.pw input) {
		min-height: 2.75rem;
	}
	/* a focus ring that reads on the cream and the dark panels alike */
	.door :global(input:focus-visible) {
		outline: 3px solid var(--focus);
		outline-offset: 2px;
	}
	.error {
		margin: 0;
		padding: 0.6rem 0.75rem;
		border-radius: var(--radius-sm);
		border: 1px solid color-mix(in srgb, var(--hidden) 35%, var(--rule));
		border-left: 4px solid var(--hidden);
		background: color-mix(in srgb, var(--hidden) 8%, var(--surface));
	}
	.submit {
		width: 100%;
		min-height: 2.875rem;
		margin-top: 0.25rem;
		font-size: 1rem;
	}
	.submit:focus-visible {
		outline: 3px solid var(--focus);
		outline-offset: 2px;
	}
	.submit:disabled {
		opacity: 0.75;
		cursor: progress;
	}
	.setup {
		margin: 0;
		padding-top: 1rem;
		border-top: 1px solid var(--rule);
		text-align: center;
		font-size: 0.9375rem;
	}
	.setup a {
		color: var(--accent);
		font-weight: 700;
	}
</style>
