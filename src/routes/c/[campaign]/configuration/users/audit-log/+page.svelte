<script lang="ts">
	import UserAvatar from '#lib/components/avatar/UserAvatar.svelte';
	import { exactTime, timeAgo } from '#lib/time';

	let { data } = $props();

	const ACTION_LABEL: Record<string, string> = {
		'gm.setup': 'Game Master account initialized',
		'owner.setup': 'Master User account initialized',
		'account.suspended': 'Account suspended',
		'mfa.required': 'Two-factor made mandatory',
		'mfa.not-required': 'Two-factor made optional',
		'mfa.replaced': 'Authenticator app replaced',
		'account.created': 'Account created',
		'profile.image': 'Profile image uploaded',
		'account.updated': 'Account edited',
		'account.role-changed': 'Role changed',
		'account.type-changed': 'Account type changed',
		'account.type-migrated': 'Account carried over to the new account types',
		'account.roles-changed': 'Roles changed',
		'account.permissions-changed': 'Member permissions changed',
		'role.created': 'Role created',
		'role.updated': 'Role edited',
		'role.moved': 'Role moved',
		'role.deleted': 'Role deleted',
		'directory.permissions-changed': 'Directory permissions changed',
		'entry.published': 'Entry published to the public site',
		'campaign.public-site-changed': 'Public site settings changed',
		'entry.unpublished': 'Entry taken off the public site',
		'public-site.changed': 'Public site settings changed',
		'account.disabled': 'Account disabled',
		'account.reactivated': 'Account reactivated',
		'account.deleted': 'Account deleted',
		'account.activated': 'Invitation redeemed',
		'invitation.created': 'Invitation created',
		'invitation.regenerated': 'Invitation regenerated',
		'invitation.revoked': 'Invitation revoked',
		'password.reset.started': 'Password reset started',
		'password.reset.completed': 'Password reset completed',
		'password.changed': 'Password changed',
		'auth.signed-in': 'Signed in',
		'auth.signed-out': 'Signed out',
		'auth.failed': 'Failed sign-in attempt',
		'auth.locked': 'Sign-in paused for an account',
		'auth.address-locked': 'Sign-in paused for an address',
		'session.revoked': 'Session signed out',
		'session.revoked-others': 'Other sessions signed out',
		'mfa.enabled': 'Two-factor turned on',
		'mfa.disabled': 'Two-factor turned off',
		'mfa.reset': 'Two-factor reset',
		'mfa.recovery-used': 'Recovery code used',
		'mfa.recovery-regenerated': 'Recovery codes regenerated',
		'security.settings-changed': 'Security settings changed',
		'import.completed': 'Data imported',
		'import.rolled-back': 'Import rolled back',
		'import.partly-rolled-back': 'Import partly rolled back',
		'import.access-changed': 'Import permission changed'
	};
</script>

<svelte:head><title>Audit Log · Campaign Settings · {data.campaign.name}</title></svelte:head>

<div class="page">
	<p class="kicker">Accounts & Roles</p>
	<h1>Audit Log</h1>
	<p class="lede">The last 100 account, sign-in and security events, newest first. Each one names who did it and what their account was at the time.</p>

	{#if data.auditLog.length}
		<ol class="audit">
			{#each data.auditLog as a (a.id)}
				<li>
					<time datetime={a.at} title={exactTime(a.at)}>{timeAgo(a.at)}</time>
					<span><strong>{ACTION_LABEL[a.action] ?? a.action}</strong>{a.target ? `: ${a.target}` : ''}{a.detail ? ` (${a.detail})` : ''}</span>
					<span class="by">by {#if a.actorAvatar}<UserAvatar user={a.actorAvatar} size={18} decorative />{/if}{a.actor}{#if a.ip}<span class="ip"> · {a.ip}</span>{/if}</span>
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
	.by :global(> *:first-child) {
		margin-right: 0.3rem;
		vertical-align: middle;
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
