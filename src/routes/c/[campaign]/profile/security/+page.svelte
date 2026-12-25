<script lang="ts">
	import { enhance } from '$app/forms';
	import PasswordInput from '#lib/components/auth/PasswordInput.svelte';
	import RecoveryCodes from '#lib/components/auth/RecoveryCodes.svelte';
	import { exactTime, timeAgo } from '#lib/time';

	let { data, form } = $props();
	const errors = $derived<Record<string, string>>((form?.errors as Record<string, string>) ?? {});
	const err = (f: string, k: string) => (form?.form === f && errors[k] ? errors[k] : null);
	const keep = () => async ({ update }: { update: (o?: { reset?: boolean }) => Promise<void> }) => update({ reset: false });

	const LABEL: Record<string, string> = {
		'auth.signed-in': 'Signed in',
		'auth.failed': 'Failed sign-in attempt',
		'auth.locked': 'Sign-in paused after repeated failures',
		'auth.signed-out': 'Signed out',
		'password.changed': 'Password changed',
		'password.reset.completed': 'Password reset with a link',
		'mfa.enabled': 'Two-factor turned on',
		'mfa.disabled': 'Two-factor turned off',
		'mfa.reset': 'Two-factor reset',
		'mfa.recovery-used': 'Recovery code used',
		'mfa.recovery-regenerated': 'New recovery codes made',
		'mfa.replaced': 'Authenticator app replaced',
		'mfa.required': 'Two-factor made mandatory for your account',
		'mfa.not-required': 'Two-factor made optional for your account',
		'session.revoked': 'Session signed out',
		'session.revoked-others': 'Other sessions signed out'
	};
</script>

<svelte:head><title>Security · Your account</title></svelte:head>

{#snippet codeField(f: string, label = 'Code from your authenticator app (or a recovery code)')}
	{#if data.mfa}
		<div class="field">
			<label for="{f}-code">{label}</label>
			<input id="{f}-code" name="code" autocomplete="one-time-code" inputmode="numeric" maxlength="24" required aria-invalid={!!err(f, 'code')} aria-describedby={err(f, 'code') ? `${f}-code-e` : undefined} />
			{#if err(f, 'code')}<p class="form-error" id="{f}-code-e">{err(f, 'code')}</p>{/if}
		</div>
	{/if}
{/snippet}

{#snippet passwordField(f: string)}
	<div class="field">
		<label for="{f}-current">Current password</label>
		<PasswordInput id="{f}-current" name="current" invalid={!!err(f, 'current')} describedby={err(f, 'current') ? `${f}-current-e` : undefined} />
		{#if err(f, 'current')}<p class="form-error" id="{f}-current-e">{err(f, 'current')}</p>{/if}
	</div>
{/snippet}

{#if data.low !== null}
	<p class="flash warn" role="status">You have {data.low} recovery code{data.low === 1 ? '' : 's'} left. Make new ones below.</p>
{/if}
{#if form?.saved}<p class="flash" role="status">{form.saved}</p>{/if}

<section class="panel" aria-labelledby="pw-h">
	<h2 id="pw-h">Password</h2>
	<p class="muted">
		{#if data.passwordChangedAt}Last changed {timeAgo(data.passwordChangedAt)}.{/if}
		There's no need to change it on a schedule; change it if you think someone else knows it.
	</p>
	<form method="POST" action="?/password" class="ledger-form stack" use:enhance={keep}>
		<input type="text" name="username" value={data.account?.username} autocomplete="username" hidden readonly />
		<div class="field">
			<label for="pw-current">Current password</label>
			<PasswordInput id="pw-current" name="current" invalid={!!err('password', 'current')} describedby={err('password', 'current') ? 'pw-current-e' : undefined} />
			{#if err('password', 'current')}<p class="form-error" id="pw-current-e">{err('password', 'current')}</p>{/if}
		</div>
		<div class="field">
			<label for="pw-new">New password</label>
			<PasswordInput id="pw-new" name="password" autocomplete="new-password" minlength={data.minLength} invalid={!!err('password', 'password')} describedby={err('password', 'password') ? 'pw-new-e' : 'pw-new-h'} />
			{#if err('password', 'password')}<p class="form-error" id="pw-new-e">{err('password', 'password')}</p>{:else}<p class="hint" id="pw-new-h">At least {data.minLength} characters. A few unrelated words make a strong passphrase; a password manager can make one for you.</p>{/if}
		</div>
		<div class="field">
			<label for="pw-confirm">Confirm new password</label>
			<PasswordInput id="pw-confirm" name="confirm" autocomplete="new-password" invalid={!!err('password', 'confirm')} describedby={err('password', 'confirm') ? 'pw-confirm-e' : undefined} />
			{#if err('password', 'confirm')}<p class="form-error" id="pw-confirm-e">{err('password', 'confirm')}</p>{/if}
		</div>
		{@render codeField('password')}
		<div><button class="btn primary">Change password</button></div>
		<p class="hint">Your other sessions are signed out when you change it.</p>
	</form>
</section>

<section class="panel" aria-labelledby="mfa-h">
	<h2 id="mfa-h">Two-factor sign-in</h2>
	{#if data.mfa}
		<p><span class="badge on">On</span> Signing in asks for a code from your authenticator app. Turned on {timeAgo(data.mfa.enabledAt)}.</p>
		<p><a class="btn" href="/account/two-factor?replace=1&next={encodeURIComponent(`/c/${data.campaign?.slug ?? ''}/profile/security`)}">Replace authenticator app</a> <span class="muted">Moving to a new phone? Set up the new app here; the old one stops working.</span></p>
		{#if data.mfaRequired}
			<p class="muted">
				{#if data.mfaRequired === 'master'}The Master User always uses two-factor sign-in, so it can't be turned off. Keep your recovery codes safe: nobody else can reset it.
				{:else if data.mfaRequired === 'type'}Your account type requires two-factor sign-in, so it can't be turned off. If you lose your phone, use a recovery code or ask whoever manages your account to reset it.
				{:else if data.mfaRequired === 'role'}One of your roles requires two-factor sign-in, so it can't be turned off. If you lose your phone, use a recovery code or ask whoever manages your account to reset it.
				{:else}Two-factor sign-in is required for your account, so it can't be turned off. If you lose your phone, use a recovery code or ask whoever manages your account to reset it.{/if}
			</p>
		{:else}
			<details class="danger" open={form?.form === 'disable'}>
				<summary>Turn off two-factor sign-in</summary>
				<form method="POST" action="?/disableMfa" class="ledger-form stack" use:enhance={keep}>
					{@render passwordField('disable')}
					{@render codeField('disable')}
					<div><button class="btn danger">Turn off</button></div>
				</form>
			</details>
		{/if}
	{:else}
		<p><span class="badge">Off</span> Add a second step to signing in: a 6-digit code from an app on your phone, so a stolen password isn't enough.</p>
		<a class="btn primary" href="/account/two-factor?next={encodeURIComponent(`/c/${data.campaign?.slug ?? ''}/profile/security`)}">Set up two-factor sign-in</a>
	{/if}
</section>

{#if data.mfa}
	<section class="panel" aria-labelledby="rc-h">
		<h2 id="rc-h">Recovery codes</h2>
		{#if form?.recoveryCodes}
			<RecoveryCodes codes={form.recoveryCodes} campaign={form.campaign ?? ''} />
		{:else}
			<p>
				<strong>{data.mfa.recoveryLeft} of 10</strong> left, made {timeAgo(data.mfa.recoveryCreatedAt)}. Each one signs you in once without your phone.
			</p>
			<form method="POST" action="?/regenerate" class="ledger-form stack" use:enhance={keep}>
				{@render passwordField('regenerate')}
				{@render codeField('regenerate')}
				<div><button class="btn">Make new recovery codes</button></div>
				<p class="hint">Your current codes stop working.</p>
			</form>
		{/if}
	</section>
{/if}

<section class="panel" aria-labelledby="act-h">
	<h2 id="act-h">Recent security activity</h2>
	{#if data.activity.length}
		<ol class="activity">
			{#each data.activity as a (a.id)}
				<li class:bad={a.action === 'auth.failed' || a.action === 'auth.locked'}>
					<time datetime={a.at} title={exactTime(a.at)}>{timeAgo(a.at)}</time>
					<span>{LABEL[a.action] ?? a.action}{a.byOther && a.actor ? ` by ${a.actor}` : ''}{a.detail && a.action !== 'auth.signed-in' ? ` (${a.detail})` : ''}</span>
					<span class="muted">{a.ip ?? ''}</span>
				</li>
			{/each}
		</ol>
	{:else}
		<p class="muted">Nothing yet.</p>
	{/if}
	<p class="hint">Something here that wasn't you? Change your password and sign out your other sessions.</p>
</section>

<style>
	.stack {
		display: grid;
		gap: 0.75rem;
		max-width: 28rem;
	}
	.stack .field {
		margin: 0;
	}
	.hint {
		color: var(--ink-3);
		font-size: 0.85rem;
		margin: 0;
	}
	.warn {
		background: color-mix(in srgb, var(--warn) 16%, transparent);
	}
	.badge {
		display: inline-block;
		padding: 0.05rem 0.5rem;
		border-radius: 999px;
		font-size: 0.8rem;
		font-weight: 600;
		background: var(--rule);
		margin-right: 0.3rem;
	}
	.badge.on {
		background: color-mix(in srgb, var(--tone-ally) 25%, transparent);
	}
	details.danger summary {
		cursor: pointer;
		color: var(--ink-2);
		margin: 0.5rem 0;
	}
	.activity {
		list-style: none;
		padding: 0;
		margin: 0 0 0.5rem;
		font-size: 0.9rem;
	}
	.activity li {
		display: grid;
		grid-template-columns: 7.5rem minmax(0, 1fr) auto;
		gap: 0.75rem;
		padding: 0.4rem 0;
		border-bottom: 1px solid var(--rule);
	}
	.activity li.bad span:first-of-type {
		color: var(--hidden);
	}
	.activity time {
		color: var(--ink-3);
	}
	@media (max-width: 640px) {
		.activity li {
			grid-template-columns: 1fr;
			gap: 0.1rem;
		}
	}
</style>
