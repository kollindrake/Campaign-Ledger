<script lang="ts">
	import { enhance } from '$app/forms';
	import AuthPage from '#lib/components/auth/AuthPage.svelte';

	let { data, form } = $props();
	let busy = $state(false);
	let recovery = $state(false);
</script>

<AuthPage title="Two-factor sign-in" campaign={data.campaign}>
	<h1>Two-factor sign-in</h1>
	<p class="lead">
		{#if recovery}Enter one of the recovery codes you saved when you set up two-factor sign-in. Each code works once.{:else}Open your authenticator app and enter the 6-digit code for this ledger.{/if}
	</p>
	<form
		method="POST"
		class="card"
		use:enhance={() => {
			busy = true;
			return async ({ update }) => {
				await update();
				busy = false;
			};
		}}
	>
		<div class="field">
			<label for="code">{recovery ? 'Recovery code' : 'Authentication code'}</label>
			{#key recovery}
				<!-- svelte-ignore a11y_autofocus -->
				<input
					id="code"
					name="code"
					autocomplete="one-time-code"
					inputmode={recovery ? 'text' : 'numeric'}
					pattern={recovery ? undefined : '[0-9 ]{6,7}'}
					maxlength={recovery ? 24 : 7}
					placeholder={recovery ? 'xxxx-xxxx-xxxx-xxxx' : '123456'}
					autocapitalize="none"
					spellcheck="false"
					required
					autofocus
					aria-invalid={!!form?.error}
					aria-describedby={form?.error ? 'code-error' : undefined}
				/>
			{/key}
		</div>
		{#if form?.error}<p class="error" id="code-error" role="alert">{form.error}</p>{/if}
		<button class="btn primary" disabled={busy}>{busy ? 'Checking…' : 'Verify'}</button>
	</form>
	<p class="alt">
		<button type="button" class="linkish" onclick={() => (recovery = !recovery)}>{recovery ? 'Use my authenticator app instead' : 'Use a recovery code'}</button>
	</p>
	<p class="hint">Lost your phone and your recovery codes? Ask your Game Master to reset two-factor sign-in for your account.</p>
	<p class="alt"><a href="/login">Start again</a></p>
</AuthPage>

<style>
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
