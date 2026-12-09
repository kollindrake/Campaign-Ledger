<script lang="ts">
	import { enhance } from '$app/forms';
	import AuthPage from '#lib/components/auth/AuthPage.svelte';
	import PasswordInput from '#lib/components/auth/PasswordInput.svelte';

	let { data, form } = $props();
	let busy = $state(false);
	const v = $derived(form?.values ?? { username: '', email: '', code: data.code });
	const errors = $derived<Record<string, string>>(form?.errors ?? {});
	const err = (k: string) => (errors[k] ? `e-${k}` : undefined);
</script>

<AuthPage title="Create Campaign Owner account" campaign={data.campaign}>
	<h1>Create Campaign Owner account</h1>
	{#if data.closed}
		<p class="notice bad" role="status">The Campaign Owner account already exists, so setup is closed. Ask the server owner to set <code>INITIAL_SETUP_ENABLED</code> to <code>false</code>.</p>
		<p class="alt"><a href="/login">Go to sign in</a></p>
	{:else}
		<p class="lead">
			The Campaign Owner has full control of this ledger: every account, setting and campaign. There is one, and it always signs in with two-factor: after this you'll set up an authenticator app.
			{#if data.claimName}This ledger already has a game master profile, <strong>{data.claimName}</strong>; your account takes it over, with its campaign and bookmarks.{/if}
		</p>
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
			<div class="field">
				<label for="code">Setup code</label>
				<input id="code" name="code" value={v.code ?? ''} autocomplete="off" autocapitalize="characters" spellcheck="false" required maxlength="64" aria-invalid={!!errors.code} aria-describedby={err('code') ?? 'h-code'} />
				{#if errors.code}<p class="error" id="e-code">{errors.code}</p>{:else}<p class="hint" id="h-code">Printed in the server log when Campaign Ledger starts (in a GitHub Codespace: run bash scripts/codespace.sh status in the terminal). It proves you run this server.</p>{/if}
			</div>
			<div class="field">
				<label for="username">Username</label>
				<input id="username" name="username" value={v.username} autocomplete="username" autocapitalize="none" spellcheck="false" required maxlength="32" aria-invalid={!!errors.username} aria-describedby={err('username') ?? 'h-username'} />
				{#if errors.username}<p class="error" id="e-username">{errors.username}</p>{:else}<p class="hint" id="h-username">Lowercase letters, numbers, dots, dashes or underscores.</p>{/if}
			</div>
			<div class="field">
				<label for="email">Email address</label>
				<input id="email" name="email" type="email" value={v.email} autocomplete="email" required maxlength="254" aria-invalid={!!errors.email} aria-describedby={err('email')} />
				{#if errors.email}<p class="error" id="e-email">{errors.email}</p>{/if}
			</div>
			<div class="field">
				<label for="password">Password</label>
				<PasswordInput id="password" name="password" autocomplete="new-password" minlength={data.minLength} invalid={!!errors.password} describedby={err('password') ?? 'h-password'} />
				{#if errors.password}<p class="error" id="e-password">{errors.password}</p>{:else}<p class="hint" id="h-password">At least {data.minLength} characters. A few unrelated words make a strong passphrase; a password manager works too.</p>{/if}
			</div>
			<div class="field">
				<label for="confirm">Confirm password</label>
				<PasswordInput id="confirm" name="confirm" autocomplete="new-password" invalid={!!errors.confirm} describedby={err('confirm')} />
				{#if errors.confirm}<p class="error" id="e-confirm">{errors.confirm}</p>{/if}
			</div>
			{#if form?.error}<p class="error" role="alert">{form.error}</p>{/if}
			<button class="btn primary" disabled={busy}>{busy ? 'Creating…' : 'Create Campaign Owner account'}</button>
		</form>
		<p class="alt"><a href="/login">Back to sign in</a></p>
	{/if}
</AuthPage>
