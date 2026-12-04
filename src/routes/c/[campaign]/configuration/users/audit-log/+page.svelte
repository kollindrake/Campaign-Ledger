<script lang="ts">
	import UserAvatar from '#lib/components/avatar/UserAvatar.svelte';
	import { exactTime, timeAgo } from '#lib/time';

	let { data } = $props();

	const ACTION_LABEL: Record<string, string> = {
		'gm.setup': 'Game Master account initialized',
		'account.created': 'Account created',
		'profile.image': 'Profile image uploaded',
		'account.updated': 'Account edited',
		'account.role-changed': 'Role changed',
		'account.disabled': 'Account disabled',
		'account.reactivated': 'Account reactivated',
		'account.deleted': 'Account deleted',
		'account.activated': 'Invitation redeemed',
		'invitation.created': 'Invitation created',
		'invitation.regenerated': 'Invitation regenerated',
		'invitation.revoked': 'Invitation revoked',
		'password.reset.started': 'Password reset started',
		'password.reset.completed': 'Password reset completed'
	};
</script>

<svelte:head><title>Audit Log · Configuration · {data.campaign.name}</title></svelte:head>

<div class="page">
	<p class="kicker">User Management</p>
	<h1>Audit Log</h1>
	<p class="lede">The last 100 account and sign-in administration events, newest first. Each one names who did it and their role at the time.</p>

	{#if data.auditLog.length}
		<ol class="audit">
			{#each data.auditLog as a (a.id)}
				<li>
					<time datetime={a.at} title={exactTime(a.at)}>{timeAgo(a.at)}</time>
					<span><strong>{ACTION_LABEL[a.action] ?? a.action}</strong>{a.target ? `: ${a.target}` : ''}{a.detail ? ` (${a.detail})` : ''}</span>
					<span class="by">by <span class="who">{#if a.actorAvatar}<UserAvatar user={a.actorAvatar} size={18} decorative />{/if}{a.actor}</span></span>
				</li>
			{/each}
		</ol>
	{:else}
		<p class="empty">Nothing yet.</p>
	{/if}
</div>

<style>
	.page {
		max-width: 64rem;
	}
	.lede {
		max-width: 46rem;
		color: var(--ink-2);
		margin: 0.5rem 0 1.25rem;
	}
	.audit {
		list-style: none;
		padding: 0;
		margin: 0.5rem 0 0;
		border-top: 1px solid var(--rule);
		font-size: 0.875rem;
	}
	.audit li {
		display: grid;
		grid-template-columns: 7.5rem minmax(0, 1fr) auto;
		gap: 0.75rem;
		padding: 0.45rem 0;
		border-bottom: 1px solid var(--rule);
	}
	.audit time,
	.audit .by {
		color: var(--ink-3);
	}
	.who {
		display: inline-flex;
		align-items: center;
		gap: 0.3rem;
	}
	.empty {
		color: var(--ink-3);
	}
	@media (max-width: 640px) {
		.audit li {
			grid-template-columns: 1fr;
			gap: 0.1rem;
		}
	}
</style>
