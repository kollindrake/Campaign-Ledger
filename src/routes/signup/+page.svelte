<script lang="ts">
	import { enhance } from '$app/forms';

	let { data, form } = $props();
	const next = $derived(form?.next ?? data.next);
	let pending = $state(false);
</script>

<svelte:head><title>Create account · Campaign Ledger</title></svelte:head>

<main class="auth-shell">
	<div class="auth-card panel">
		<header class="auth-head">
			<p class="kicker">Campaign Ledger</p>
			<h1>Create account</h1>
			<p class="lead">Set up your account to join campaigns and track shared lore.</p>
		</header>

		{#if form?.message}
			<p class="error-banner" role="alert">{form.message}</p>
		{/if}

		<form
			class="auth-form"
			method="POST"
			use:enhance={() => {
				pending = true;
				return async ({ update }) => {
					await update({ reset: false });
					pending = false;
				};
			}}
		>
			<input type="hidden" name="next" value={next} />

			<div class="field">
				<label for="signup-name">Display name</label>
				<input
					id="signup-name"
					name="name"
					type="text"
					autocomplete="name"
					maxlength="80"
					required
					placeholder="e.g. Alex Rivera"
					value={form?.name ?? ''}
				/>
			</div>

			<div class="field">
				<label for="signup-email">Email</label>
				<input
					id="signup-email"
					name="email"
					type="email"
					autocomplete="email"
					required
					placeholder="you@example.com"
					value={form?.email ?? ''}
				/>
			</div>

			<div class="field">
				<label for="signup-password">Password</label>
				<input
					id="signup-password"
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
				{pending ? 'Creating account…' : 'Create account'}
			</button>
		</form>

		<p class="switch-line">
			Already have an account?
			<a href={next !== '/' ? `/login?next=${encodeURIComponent(next)}` : '/login'}>Sign in</a>
		</p>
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
		max-width: 26.5rem;
		padding: clamp(1.35rem, 3vw, 2rem);
		display: flex;
		flex-direction: column;
		gap: 1.1rem;
	}
	.auth-head {
		display: flex;
		flex-direction: column;
		gap: 0.3rem;
	}
	h1 {
		font-size: clamp(1.75rem, 4vw, 2.25rem);
	}
	.lead,
	.hint {
		color: var(--ink-3);
		font-size: 0.88rem;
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
	.switch-line {
		font-size: 0.9rem;
		color: var(--ink-2);
		text-align: center;
	}
</style>
