<script lang="ts">
	import { enhance } from '$app/forms';

	let { data, form } = $props();
	const errors = $derived<Record<string, string>>((form && 'errors' in form ? form.errors : {}) as Record<string, string>);
	const lock = (s: number) => (s >= 3600 ? `${s / 3600} h` : `${s / 60} min`);
</script>

<svelte:head><title>Security · Campaign Settings · {data.campaign.name}</title></svelte:head>

<div class="page">
	<p class="kicker">Accounts & Roles</p>
	<h1>Security</h1>
	<p class="lede">Sign-in rules for every account. Changes apply on each account's next request; nobody is signed out by saving.</p>

	{#if form && 'saved' in form}<p class="flash" role="status">{form.saved}</p>{/if}
	{#if form && 'error' in form}<p class="form-error" role="alert">{form.error}</p>{/if}

	<form method="POST" class="ledger-form" use:enhance={() => async ({ update }) => update({ reset: false })}>
		<section class="block" aria-labelledby="mfa-h">
			<h2 id="mfa-h">Two-factor sign-in</h2>
			<p class="muted">Required: these accounts set up an authenticator app at their next sign-in and can't turn it off. Optional: each person decides in Your account → Security, unless their account type, one of their roles, or their own Require 2FA switch (Members) says otherwise. The Master User always uses two-factor.</p>
			<div class="table-wrap">
				<table>
					<thead><tr><th scope="col">Accounts</th><th scope="col">Two-factor</th><th scope="col">Set up</th></tr></thead>
					<tbody>
						{#each data.types as r (r.id)}
							<tr>
								<th scope="row">{r.label}</th>
								<td>
									{#if r.id === 'master_user'}
										<span class="locked">Required (always)</span>
									{:else}
										<select name="mfa-{r.id}" aria-label="Two-factor for {r.label}">
											<option value="required" selected={data.policy.mfa[r.id] === 'required'}>Required</option>
											<option value="optional" selected={data.policy.mfa[r.id] === 'optional'}>Optional</option>
										</select>
									{/if}
								</td>
								<td>{r.enrolled} of {r.active} active</td>
							</tr>
						{/each}
						{#each data.roles as r (r.id)}
							<tr>
								<th scope="row">{r.label} <span class="muted">role</span></th>
								<td>
									<select name="role-{r.id}" aria-label="Two-factor for the {r.label} role">
										<option value="required" selected={r.required}>Required</option>
										<option value="optional" selected={!r.required}>Optional</option>
									</select>
								</td>
								<td>{r.enrolled} of {r.active} active</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		</section>

		<section class="block" aria-labelledby="sess-h">
			<h2 id="sess-h">Sessions</h2>
			<div class="grid">
				<div class="field">
					<label for="sessionIdleHours">Sign out after inactivity (hours)</label>
					<input id="sessionIdleHours" name="sessionIdleHours" type="number" min={data.limits.sessionIdleHours.min} max={data.limits.sessionIdleHours.max} value={data.policy.sessionIdleHours} required aria-invalid={!!errors.sessionIdleHours} />
					{#if errors.sessionIdleHours}<p class="form-error small">{errors.sessionIdleHours}</p>{:else}<p class="hint">Default {data.defaults.sessionIdleHours} (a week).</p>{/if}
				</div>
				<div class="field">
					<label for="sessionDays">Longest session (days)</label>
					<input id="sessionDays" name="sessionDays" type="number" min={data.limits.sessionDays.min} max={data.limits.sessionDays.max} value={data.policy.sessionDays} required aria-invalid={!!errors.sessionDays} />
					{#if errors.sessionDays}<p class="form-error small">{errors.sessionDays}</p>{:else}<p class="hint">Sign in again after this, however active. Default {data.defaults.sessionDays}.</p>{/if}
				</div>
			</div>
		</section>

		<section class="block" aria-labelledby="links-h">
			<h2 id="links-h">Invitation and reset links</h2>
			<div class="grid">
				<div class="field">
					<label for="inviteHours">Invitations valid for (hours)</label>
					<input id="inviteHours" name="inviteHours" type="number" min={data.limits.inviteHours.min} max={data.limits.inviteHours.max} value={data.policy.inviteHours} required aria-invalid={!!errors.inviteHours} />
					{#if errors.inviteHours}<p class="form-error small">{errors.inviteHours}</p>{:else}<p class="hint">The default when making a link. Default {data.defaults.inviteHours}.</p>{/if}
				</div>
				<div class="field">
					<label for="resetHours">Password reset links valid for (hours)</label>
					<input id="resetHours" name="resetHours" type="number" min={data.limits.resetHours.min} max={data.limits.resetHours.max} value={data.policy.resetHours} required aria-invalid={!!errors.resetHours} />
					{#if errors.resetHours}<p class="form-error small">{errors.resetHours}</p>{:else}<p class="hint">Default {data.defaults.resetHours}.</p>{/if}
				</div>
			</div>
		</section>

		<section class="block" aria-labelledby="audit-h">
			<h2 id="audit-h">Audit log</h2>
			<div class="grid">
				<div class="field">
					<label for="auditRetentionDays">Keep events for (days)</label>
					<input id="auditRetentionDays" name="auditRetentionDays" type="number" min={data.limits.auditRetentionDays.min} max={data.limits.auditRetentionDays.max} value={data.policy.auditRetentionDays} required aria-invalid={!!errors.auditRetentionDays} />
					{#if errors.auditRetentionDays}<p class="form-error small">{errors.auditRetentionDays}</p>{:else}<p class="hint">Default {data.defaults.auditRetentionDays}. At most the newest 20,000 events are kept.</p>{/if}
				</div>
			</div>
		</section>

		<section class="block" aria-labelledby="rules-h">
			<h2 id="rules-h">Sign-in limits and recovery</h2>
			<ul class="facts">
				<li>Wrong passwords or codes pause sign-in for an account: after {data.rules.account.every} failures for {lock(data.rules.account.locks[0])}, then {data.rules.account.locks.slice(1).map(lock).join(', ')} for each further {data.rules.account.every}. Pauses end on their own; there are no permanent lockouts.</li>
				<li>From one address: after {data.rules.ip.every} failures for {lock(data.rules.ip.locks[0])}, growing to {lock(data.rules.ip.locks.at(-1)!)}.</li>
				<li>Every failure, pause and sign-in is in the Audit Log. The message is always the same, so it doesn't reveal which accounts exist.</li>
				<li>Recovery: each person's 10 single-use recovery codes, password reset links from Members, and Reset two-factor sign-in (also in Members).</li>
			</ul>
		</section>

		{#if data.needPassword}
			<div class="field confirm">
				<label for="current">Your password, to save</label>
				<input id="current" name="current" type="password" autocomplete="current-password" required />
			</div>
		{/if}
		<div class="actions"><button class="btn primary">Save security settings</button></div>
	</form>
</div>

<style>
	.page {
		max-width: 56rem;
	}
	.lede {
		color: var(--ink-2);
		margin: 0.5rem 0 1.25rem;
	}
	.block {
		margin-bottom: 1.75rem;
	}
	h2 {
		font-size: 1.1rem;
		margin: 0 0 0.4rem;
	}
	.muted,
	.hint {
		color: var(--ink-3);
	}
	.hint {
		font-size: 0.85rem;
		margin: 0.2rem 0 0;
	}
	.grid {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(15rem, 1fr));
		gap: 1rem;
	}
	.table-wrap {
		overflow-x: auto;
	}
	table {
		border-collapse: collapse;
		min-width: 24rem;
	}
	th,
	td {
		text-align: left;
		padding: 0.45rem 0.75rem 0.45rem 0;
		border-bottom: 1px solid var(--rule);
	}
	.facts {
		margin: 0;
		padding-left: 1.2rem;
		display: grid;
		gap: 0.35rem;
		color: var(--ink-2);
	}
	.locked {
		font-weight: 600;
		color: var(--ink-2);
	}
	.confirm {
		max-width: 20rem;
	}
	.flash {
		padding: 0.55rem 0.8rem;
		border-radius: 8px;
		background: color-mix(in srgb, var(--accent, #2a9d8f) 12%, transparent);
	}
</style>
