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
</script>

<AuthPage title="Sign in" campaign={data.campaign}>
	<h1>Sign in</h1>
	{#if notice && !form}<p class="notice" role="status">{notice}</p>{/if}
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
		<input type="hidden" name="next" value={data.next} />
		<div class="field">
			<label for="login">Username or email</label>
			<!-- svelte-ignore a11y_autofocus -->
			<input id="login" name="login" value={form?.values?.login ?? ''} autocomplete="username" autocapitalize="none" spellcheck="false" required autofocus />
		</div>
		<div class="field">
			<label for="password">Password</label>
			<PasswordInput id="password" name="password" invalid={!!form?.error} describedby={form?.error ? 'login-error' : undefined} />
		</div>
		{#if form?.error}<p class="error" id="login-error" role="alert">{form.error}</p>{/if}
		<button class="btn primary" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
	</form>
	<p class="hint">Accounts are created by your Game Master. Use the invitation link they sent you to set your password.</p>
	{#if data.setupLink}
		<p class="alt"><a href="/setup">Create Campaign Owner Account</a></p>
	{/if}
</AuthPage>
