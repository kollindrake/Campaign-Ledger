<script lang="ts">
	import { enhance } from '$app/forms';
	import AuthPage from '#lib/components/auth/AuthPage.svelte';
	import PasswordInput from '#lib/components/auth/PasswordInput.svelte';
	import RecoveryCodes from '#lib/components/auth/RecoveryCodes.svelte';

	let { data, form } = $props();
	let busy = $state(false);
	const setup = $derived(form?.enrollment ?? data.enrollment);
	let showKey = $state(false);
</script>

<AuthPage title="Set up two-factor sign-in" campaign={data.campaign}>
	{#if form?.recoveryCodes}
		<h1>Save your recovery codes</h1>
		<p class="notice" role="status">{data.replace ? 'Your new authenticator app is set up. The old one and your old recovery codes no longer work.' : 'Two-factor sign-in is on.'}</p>
		<RecoveryCodes codes={form.recoveryCodes} campaign={data.campaign} />
		<a class="btn primary" href={form.next}>I've saved them, continue</a>
	{:else if data.done}
		<h1>Two-factor sign-in is on</h1>
		<p class="lead">Your account already uses an authenticator app. Manage it from your account's Security tab.</p>
		<a class="btn primary" href={data.next}>Continue</a>
	{:else if setup}
		<h1>{data.replace ? 'Replace your authenticator app' : 'Set up two-factor sign-in'}</h1>
		<p class="lead">
			{#if data.replace}Set up the new app below. Your old app and your current recovery codes keep working until the new app's code is confirmed; then they stop and you get new recovery codes.
			{:else if data.required}Your account needs a second step when signing in. Set it up now to continue.{:else}Add a second step to signing in: a code from an app on your phone.{/if}
		</p>
		<ol class="steps">
			<li>Install an authenticator app if you don't have one: Microsoft Authenticator, Google Authenticator, Aegis, Bitwarden or 1Password all work.</li>
			<li>In the app, add an account and scan this code.</li>
		</ol>
		<figure class="qr">
			{@html setup.qrSvg}
			<figcaption>
				<button type="button" class="linkish" aria-expanded={showKey} onclick={() => (showKey = !showKey)}>{showKey ? 'Hide the key' : "Can't scan? Type a key instead"}</button>
				{#if showKey}
					<p>Choose "time-based", then enter this key:</p>
					<code class="key">{setup.manualKey}</code>
				{/if}
			</figcaption>
		</figure>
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
			<input type="hidden" name="token" value={setup.token} />
			<input type="hidden" name="next" value={data.next} />
			<input type="hidden" name="replace" value={data.replace ? '1' : ''} />
			{#if data.needPassword}
				<div class="field">
					<label for="current">Current password</label>
					<PasswordInput id="current" name="current" invalid={form?.field === 'current'} describedby={form?.field === 'current' ? 'tf-error' : undefined} />
				</div>
			{/if}
			{#if data.replace}
				<div class="field">
					<label for="oldCode">Code from your <strong>current</strong> app (or a recovery code)</label>
					<input id="oldCode" name="oldCode" autocomplete="off" inputmode="numeric" maxlength="24" required aria-invalid={form?.field === 'oldCode'} />
				</div>
			{/if}
			<div class="field">
				<label for="code">3. Enter the 6-digit code the {data.replace ? 'new ' : ''}app shows</label>
				<input id="code" name="code" autocomplete="one-time-code" inputmode="numeric" pattern="[0-9 ]{'{'}6,7{'}'}" maxlength="7" placeholder="123456" required aria-invalid={form?.field === 'code'} aria-describedby={form?.field === 'code' ? 'tf-error' : undefined} />
			</div>
			{#if form?.error}<p class="error" id="tf-error" role="alert">{form.error}</p>{/if}
			<button class="btn primary" disabled={busy}>{busy ? 'Checking…' : data.replace ? 'Switch to the new app' : 'Turn on two-factor sign-in'}</button>
		</form>
		{#if data.required && !data.replace}
			<form method="POST" action="/logout"><button class="btn ghost">Sign out</button></form>
		{:else}
			<p class="alt"><a href={data.next}>Not now</a></p>
		{/if}
	{:else}
		<h1>Set up two-factor sign-in</h1>
		<p class="error" role="alert">{form?.error ?? 'This setup expired.'}</p>
		<a class="btn primary" href="/account/two-factor">Start again</a>
	{/if}
</AuthPage>

<style>
	.steps {
		margin: 0;
		padding-left: 1.2rem;
		display: grid;
		gap: 0.35rem;
	}
	.qr {
		margin: 0;
		display: grid;
		justify-items: center;
		gap: 0.5rem;
	}
	.qr :global(svg) {
		width: 13rem;
		height: 13rem;
		background: #fff;
		border-radius: 8px;
	}
	.key {
		display: block;
		font-size: 1rem;
		letter-spacing: 0.05em;
		word-break: break-all;
		user-select: all;
	}
	.linkish {
		background: none;
		border: 0;
		padding: 0;
		color: var(--accent-l, #2a6f97);
		text-decoration: underline;
		font: inherit;
		cursor: pointer;
	}
</style>
