<script lang="ts">
	import { enhance } from '$app/forms';
	import { exactTime, timeAgo, timeUntil } from '#lib/time';

	let { data, form } = $props();
	const others = $derived(data.sessions.filter((s) => !s.current).length);
	const fmtIdle = (h: number) => (h % 24 === 0 ? `${h / 24} day${h === 24 ? '' : 's'}` : `${h} hour${h === 1 ? '' : 's'}`);
</script>

<svelte:head><title>Sessions · Your account</title></svelte:head>

{#if form?.saved}<p class="flash" role="status">{form.saved}</p>{/if}
{#if form?.error}<p class="form-error" role="alert">{form.error}</p>{/if}

<section class="panel" aria-labelledby="s-h">
	<div class="title-row">
		<h2 id="s-h">Where you're signed in</h2>
		<form method="POST" action="?/others" use:enhance>
			<button class="btn" disabled={!others}>Sign out all other sessions</button>
		</form>
	</div>
	<p class="muted">A session ends after {fmtIdle(data.policy.idleHours)} without use, and {data.policy.days} day{data.policy.days === 1 ? '' : 's'} after signing in at the latest.</p>
	<div class="table-wrap">
		<table class="phone-cards">
			<thead>
				<tr><th scope="col">Device</th><th scope="col">IP address</th><th scope="col">Signed in</th><th scope="col">Last active</th><th scope="col">Expires</th><th scope="col">Status</th><th scope="col"><span class="sr-only">Actions</span></th></tr>
			</thead>
			<tbody>
				{#each data.sessions as s (s.ref)}
					<tr class:current={s.current}>
						<td data-label="Device">{s.device}{#if s.mfa}<span class="tag" title="Signed in with two-factor">2FA</span>{/if}</td>
						<td class="mono" data-label="IP address">{s.ip ?? 'Unknown'}</td>
						<td data-label="Signed in"><time datetime={s.createdAt} title={exactTime(s.createdAt)}>{timeAgo(s.createdAt)}</time></td>
						<td data-label="Last active"><time datetime={s.lastSeenAt} title={exactTime(s.lastSeenAt)}>{s.current ? 'Now' : timeAgo(s.lastSeenAt)}</time></td>
						<td data-label="Expires"><time datetime={s.idleEndsAt} title="{exactTime(s.idleEndsAt)} if not used before; {exactTime(s.expiresAt)} at the latest">{timeUntil(s.idleEndsAt)}</time></td>
						<td data-label="Status">{#if s.current}<strong>This session</strong>{:else}Active{/if}</td>
						<td>
							{#if !s.current}
								<form method="POST" action="?/revoke" use:enhance>
									<input type="hidden" name="ref" value={s.ref} />
									<button class="btn ghost small" aria-label="Sign out {s.device}, {s.ip ?? 'unknown address'}">Sign out</button>
								</form>
							{/if}
						</td>
					</tr>
				{/each}
			</tbody>
		</table>
	</div>
</section>

<style>
	.title-row {
		display: flex;
		flex-wrap: wrap;
		justify-content: space-between;
		align-items: center;
		gap: 0.5rem;
	}
	.table-wrap {
		overflow-x: auto;
	}
	table {
		width: 100%;
		border-collapse: collapse;
		font-size: 0.9rem;
	}
	th,
	td {
		text-align: left;
		padding: 0.5rem 0.6rem;
		border-bottom: 1px solid var(--rule);
		white-space: nowrap;
	}
	tr.current td {
		background: color-mix(in srgb, var(--accent) 8%, transparent);
	}
	.mono {
		font-family: var(--font-mono, monospace);
		font-size: 0.85rem;
	}
	.tag {
		margin-left: 0.4rem;
		font-size: 0.7rem;
		font-weight: 600;
		padding: 0.05rem 0.35rem;
		border-radius: 4px;
		background: var(--rule);
	}
	.sr-only {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip: rect(0 0 0 0);
	}
</style>
