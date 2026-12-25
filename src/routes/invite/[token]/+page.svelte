<script lang="ts">
	import { enhance } from '$app/forms';
	import AuthPage from '#lib/components/auth/AuthPage.svelte';
	import PasswordInput from '#lib/components/auth/PasswordInput.svelte';

	let { data, form } = $props();
	let busy = $state(false);
	const errors = $derived<Record<string, string>>(form?.errors ?? {});
	const reset = $derived(data.purpose === 'reset');
	const title = $derived(reset ? 'Choose a new password' : 'Activate your account');
</script>

<AuthPage {title} campaign={data.campaign}>
	<h1>{data.problem ? 'This link can’t be used' : title}</h1>
	{#if data.problem || !data.account}
		<p class="notice bad" role="alert">{data.problem}</p>
		<p class="alt"><a href="/login">Go to sign in</a></p>
	{:else}
		<p class="lead">
			{#if reset}A campaign administrator started a password reset for this account. Your old password works until you choose a new one here.{:else}A campaign administrator made this account for you. Choose a password to finish.{/if}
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
			<dl class="facts">
				<dt>Username</dt>
				<dd>{data.account.username}</dd>
				<dt>Display name</dt>
				<dd>{data.account.name}</dd>
				{#if data.account.email}<dt>Email</dt>
					<dd>{data.account.email}</dd>{/if}
				<dt>Role</dt>
				<dd>{data.account.role}</dd>
			</dl>
			<!-- lets password managers save the right username -->
			<input type="text" name="username" value={data.account.username} autocomplete="username" hidden readonly />
			<div class="field">
				<label for="password">{reset ? 'New password' : 'Password'}</label>
				<PasswordInput id="password" name="password" autocomplete="new-password" minlength={data.minLength} invalid={!!errors.password} describedby={errors.password ? 'e-password' : 'h-password'} />
				{#if errors.password}<p class="error" id="e-password">{errors.password}</p>{:else}<p class="hint" id="h-password">At least {data.minLength} characters. A few unrelated words make a strong passphrase.</p>{/if}
			</div>
			<div class="field">
				<label for="confirm">Confirm password</label>
				<PasswordInput id="confirm" name="confirm" autocomplete="new-password" invalid={!!errors.confirm} describedby={errors.confirm ? 'e-confirm' : undefined} />
				{#if errors.confirm}<p class="error" id="e-confirm">{errors.confirm}</p>{/if}
			</div>
			{#if form?.error}<p class="error" role="alert">{form.error}</p>{/if}
			<button class="btn primary" disabled={busy}>{busy ? 'Saving…' : reset ? 'Change password' : 'Activate account'}</button>
		</form>
		<p class="hint">This link works once and expires {new Date(data.expiresAt!).toLocaleString()}.</p>
	{/if}
</AuthPage>
