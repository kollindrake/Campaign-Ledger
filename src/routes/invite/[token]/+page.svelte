<script lang="ts">
	import { enhance } from '$app/forms';

	let { data, form } = $props();
	let pending = $state(false);
	const initialName = $derived(form && 'name' in form ? form.name : '');
	const initialEmail = $derived(form && 'email' in form ? form.email : '');
</script>

<svelte:head>
	<title>{data.valid ? `Join ${data.campaign.name}` : 'Invite unavailable'} · Campaign Ledger</title>
</svelte:head>

<main class="auth-shell">
	<div class="auth-card panel">
		{#if !data.valid}
			<header class="auth-head">
				<p class="kicker">Campaign invitation</p>
				<h1>This invite link is no longer valid</h1>
				<p class="lead">The link may have expired or already been used. Ask your game master for a fresh invite link.</p>
			</header>
			<div class="recovery-actions">
				<a class="btn primary" href={data.viewer ? '/' : '/login'}>
					{data.viewer ? 'Go to my campaigns' : 'Go to sign in'}
				</a>
			</div>
		{:else if data.viewer}
			<header class="auth-head">
				<p class="kicker">Campaign invitation</p>
				<h1>Join {data.campaign.name}</h1>
				{#if data.campaign.tagline}
					<p class="tagline">{data.campaign.tagline}</p>
				{/if}
				<p class="lead">
					Signed in as <strong>{data.viewer.name}</strong>.
					{#if data.alreadyMember}
						You are already a member of this campaign.
					{:else}
						Accepting adds you as a player with access to shared entries and notes.
					{/if}
				</p>
			</header>

			{#if form?.message}
				<p class="error-banner" role="alert">{form.message}</p>
			{/if}

			{#if data.alreadyMember}
				<a class="btn primary submit-btn" href="/c/{data.campaign.slug}">Open {data.campaign.name}</a>
			{:else}
				<form method="POST" action="?/accept" class="auth-form">
					<button class="btn primary submit-btn">Join {data.campaign.name} as a player</button>
				</form>
			{/if}
		{:else}
			<header class="auth-head">
				<p class="kicker">You’ve been invited</p>
				<h1>Join {data.campaign.name}</h1>
				{#if data.campaign.tagline}
					<p class="tagline">{data.campaign.tagline}</p>
				{/if}
				<p class="lead">Create your player account to open shared world notes and session logs.</p>
			</header>

			{#if form?.message}
				<p class="error-banner" role="alert">{form.message}</p>
			{/if}

			<form
				class="auth-form"
				method="POST"
				action="?/signupAndJoin"
				use:enhance={() => {
					pending = true;
					return async ({ update }) => {
						await update({ reset: false });
						pending = false;
					};
				}}
			>
				<div class="field">
					<label for="invite-name">Display name</label>
					<input
						id="invite-name"
						name="name"
						type="text"
						autocomplete="name"
						maxlength="80"
						required
						placeholder="e.g. Jordan Vega"
						value={initialName}
					/>
				</div>

				<div class="field">
					<label for="invite-email">Email</label>
					<input
						id="invite-email"
						name="email"
						type="email"
						autocomplete="email"
						required
						placeholder="you@example.com"
						value={initialEmail}
					/>
				</div>

				<div class="field">
					<label for="invite-password">Password</label>
					<input
						id="invite-password"
						name="password"
						type="password"
						autocomplete="new-password"
						minlength="8"
						maxlength="128"
						required
					/>
					<p class="hint">At least 8 characters.</p>
				</div>

				<button class="btn primary submit-btn" disabled={pending}>
					{pending ? 'Joining campaign…' : `Create account & join ${data.campaign.name}`}
				</button>
			</form>

			<p class="switch-line">
				Already have an account?
				<a href="/login?next={encodeURIComponent(`/invite/${data.token}`)}">Sign in to accept</a>
			</p>
		{/if}
	</div>
</main>

<style>
	.auth-shell {
		min-height: 100svh;
		display: grid;
		place-items: center;
		padding: 1.5rem 1rem;
	}
	.auth-card {
		width: 100%;
		max-width: 28rem;
		padding: clamp(1.35rem, 3vw, 2rem);
		display: flex;
		flex-direction: column;
		gap: 1.1rem;
	}
	.auth-head {
		display: flex;
		flex-direction: column;
		gap: 0.35rem;
	}
	h1 {
		font-size: clamp(1.7rem, 4vw, 2.2rem);
		overflow-wrap: anywhere;
	}
	.tagline {
		font-family: var(--font-display);
		font-style: italic;
		color: var(--ink-2);
	}
	.lead,
	.hint {
		color: var(--ink-3);
		font-size: 0.9rem;
	}
	.error-banner {
		padding: 0.75rem 0.9rem;
		border: 1px solid var(--hidden);
		border-left: 4px solid var(--hidden);
		border-radius: var(--radius-sm);
		background: color-mix(in srgb, var(--hidden) 10%, var(--surface));
		color: var(--hidden);
		font-size: 0.9rem;
		font-weight: 700;
	}
	.auth-form {
		display: flex;
		flex-direction: column;
		gap: 0.9rem;
	}
	.field {
		display: flex;
		flex-direction: column;
		gap: 0.3rem;
	}
	label {
		font-size: 0.875rem;
		font-weight: 700;
	}
	input[type='text'],
	input[type='email'],
	input[type='password'] {
		width: 100%;
		min-height: 2.65rem;
		padding: 0.55rem 0.75rem;
		border: 1px solid var(--rule-strong);
		border-radius: var(--radius-sm);
		background: var(--paper);
		font: inherit;
		color: var(--ink);
	}
	input:focus {
		background: var(--surface);
	}
	.submit-btn {
		width: 100%;
		justify-content: center;
		margin-top: 0.25rem;
	}
	.recovery-actions {
		display: flex;
		gap: 0.6rem;
	}
	.switch-line {
		font-size: 0.9rem;
		color: var(--ink-2);
		text-align: center;
	}
</style>
