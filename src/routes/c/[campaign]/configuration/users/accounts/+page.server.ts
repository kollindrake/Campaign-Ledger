import { error, fail } from '@sveltejs/kit';
import type { RequestEvent } from '@sveltejs/kit';
import type { LedgerData, SystemRole, User } from '#lib/types';
import { campaignContext } from '#lib/server/context';
import { mutate } from '#lib/server/store';
import {
	accountProblems,
	audit,
	ensureAuthTables,
	hasPassword,
	normEmail,
	normName,
	normUsername,
	removeAccount,
	syncMembership,
	wouldRemoveLastGameMaster
} from '#lib/server/auth/accounts';
import { expiryChoices } from '#lib/server/auth/config';
import { mfaEnabled, removeMfa } from '#lib/server/auth/mfa';
import { securityPolicy } from '#lib/server/auth/policy';
import { confirmIdentity, needsPassword } from '#lib/server/auth/signin';
import { db } from '#lib/server/store';
import { issueInvitation, openInvitation, revokeInvitations } from '#lib/server/auth/invitations';
import { can, isRole, ROLE_LABEL, ROLES, STATUS_LABEL, statusOf, systemRoleOf } from '#lib/server/auth/permissions';
import { clientIp } from '#lib/server/auth/request';
import { revokeSessions } from '#lib/server/auth/sessions';
import { newId } from '#lib/server/auth/tokens';
import { avatarFor, ensureAvatar } from '#lib/server/avatars';

// Configuration → User Management → Accounts. Game Masters only: everyone else,
// Assistant Game Masters and a GM previewing as a player included, gets the same 404 as a page that
// doesn't exist. Every action checks again on the server, runs inside one
// synchronous write (so its checks can't race another request) and is
// written to the audit log.
//
// Invitation links are shown once, in the response to the action that made
// them; only their hash is stored.

function adminContext(slug: string, viewer: User) {
	const ctx = campaignContext(slug, viewer);
	if (ctx.role !== 'gm' || !can(viewer, 'users.manage')) error(404, 'Not found');
	return ctx;
}

export const load = ({ params, locals }) => {
	const { data, campaign } = adminContext(params.campaign, locals.viewer);
	const now = Date.now();
	const users = data.users.map((u) => {
		const inv = openInvitation(data, u.id, now);
		return {
			id: u.id,
			username: u.handle,
			name: u.name,
			avatar: avatarFor(data, u.id),
			email: u.email ?? '',
			role: systemRoleOf(u),
			status: statusOf(u),
			createdAt: u.createdAt ?? null,
			lastLoginAt: u.lastLoginAt ?? null,
			hasPassword: hasPassword(data, u.id),
			mfa: mfaEnabled(data, u.id),
			invite: inv ? { purpose: inv.purpose, expiresAt: inv.expiresAt } : null,
			self: u.id === locals.viewer.id
		};
	});
	return {
		users,
		roles: ROLES.map((id) => ({ id, label: ROLE_LABEL[id] })),
		statuses: Object.entries(STATUS_LABEL).map(([id, label]) => ({ id, label })),
		expiry: { choices: choices(), default: securityPolicy(data).inviteHours, resetDefault: securityPolicy(data).resetHours },
		needPassword: needsPassword(locals),
		campaignName: campaign.name
	};
};

type Ev = RequestEvent<{ campaign: string }>;

async function begin(event: Ev) {
	const viewer = event.locals.viewer;
	adminContext(event.params.campaign, viewer);
	const form = await event.request.formData();
	return { form, actor: viewer, ip: clientIp(event) };
}

const roleOf = (v: FormDataEntryValue | null): SystemRole | null => (isRole(v) ? v : null);
const choices = () => {
	const p = securityPolicy(db());
	return expiryChoices(process.env, [p.inviteHours, p.resetHours]);
};
const hoursOf = (v: FormDataEntryValue | null, purpose: 'activate' | 'reset' = 'activate') => {
	const n = Number(v);
	const p = securityPolicy(db());
	return choices().some((c) => c.hours === n) ? n : purpose === 'reset' ? p.resetHours : p.inviteHours;
};
const linkFor = (event: Ev, token: string) => `${event.url.origin}/invite/${token}`;

/** Look the target up inside a write; refuses unknown ids. */
function target(data: LedgerData, id: FormDataEntryValue | null): User | null {
	return data.users.find((u) => u.id === String(id ?? '')) ?? null;
}

const LAST_GM = 'This is the only active Game Master. Make another account a Game Master first.';

export const actions = {
	create: async (event) => {
		const { form, actor, ip } = await begin(event);
		const values = { username: normUsername(form.get('username')), name: normName(form.get('name')), email: normEmail(form.get('email')), role: roleOf(form.get('role')) ?? 'player' };
		const hours = hoursOf(form.get('hours'));
		const res = mutate((data) => {
			ensureAuthTables(data);
			const errors = accountProblems(data, values);
			if (Object.keys(errors).length) return { errors };
			const user: User = {
				id: newId('u'),
				name: values.name,
				handle: values.username,
				email: values.email,
				systemRole: values.role,
				status: 'pending',
				createdAt: new Date().toISOString(),
				lastLoginAt: null
			};
			data.users.push(ensureAvatar(user));
			syncMembership(data, user);
			const { token, invitation } = issueInvitation(data, user, { purpose: 'activate', hours, actor });
			audit(data, { actor, action: 'account.created', target: user, detail: `${ROLE_LABEL[values.role]}, invitation valid ${hours} h`, ip });
			return { token, user, expiresAt: invitation.expiresAt };
		});
		if ('errors' in res) return fail(400, { form: 'create', values, errors: res.errors });
		return { message: `Created ${res.user.name}. Send them this invitation link.`, link: { userId: res.user.id, name: res.user.name, url: linkFor(event, res.token), expiresAt: res.expiresAt, purpose: 'activate' as const } };
	},

	update: async (event) => {
		const { form, actor, ip } = await begin(event);
		const id = String(form.get('id') ?? '');
		const values = { username: normUsername(form.get('username')), name: normName(form.get('name')), email: normEmail(form.get('email')), role: roleOf(form.get('role')) };
		const res = mutate((data) => {
			const u = target(data, id);
			if (!u) return { error: 'That account no longer exists.' };
			const errors = accountProblems(data, values, u.id);
			if (!values.role) errors.role = 'Choose a role.';
			if (Object.keys(errors).length) return { errors };
			const role = values.role!;
			const changes: string[] = [];
			if (role !== systemRoleOf(u)) {
				if (u.id === actor.id) return { errors: { role: "You can't change your own role. Ask another Game Master." } };
				if (role !== 'game_master' && statusOf(u) === 'active' && wouldRemoveLastGameMaster(data, u.id)) return { errors: { role: LAST_GM } };
				changes.push(`role ${ROLE_LABEL[systemRoleOf(u)]} → ${ROLE_LABEL[role]}`);
			}
			if (u.handle !== values.username) changes.push(`username ${u.handle} → ${values.username}`);
			if (u.name !== values.name) changes.push('display name');
			if ((u.email ?? '') !== values.email) changes.push('email');
			if (!changes.length) return { message: 'Nothing changed.' };
			Object.assign(u, { handle: values.username, name: values.name, email: values.email, systemRole: role });
			syncMembership(data, u);
			audit(data, { actor, action: changes.some((c) => c.startsWith('role')) ? 'account.role-changed' : 'account.updated', target: u, detail: changes.join(', '), ip });
			return { message: `Saved ${u.name}.` };
		});
		if ('errors' in res) return fail(400, { form: 'update', id, values, errors: res.errors });
		if ('error' in res) return fail(404, { error: res.error });
		return { message: res.message };
	},

	invite: async (event) => {
		const { form, actor, ip } = await begin(event);
		const hours = hoursOf(form.get('hours'));
		const res = mutate((data) => {
			const u = target(data, form.get('id'));
			if (!u) return { error: 'That account no longer exists.' };
			const status = statusOf(u);
			if (status === 'disabled') return { error: 'Reactivate the account before inviting it.' };
			if (status !== 'pending') return { error: `${u.name} has already activated their account. Use Reset password instead.` };
			const had = !!openInvitation(data, u.id);
			const { token, invitation } = issueInvitation(data, u, { purpose: 'activate', hours, actor });
			audit(data, { actor, action: had ? 'invitation.regenerated' : 'invitation.created', target: u, detail: `valid ${hours} h`, ip });
			return { token, user: u, expiresAt: invitation.expiresAt, had };
		});
		if ('error' in res) return fail(400, { error: res.error });
		return {
			message: res.had ? `New invitation for ${res.user.name}. The previous link no longer works.` : `Invitation for ${res.user.name}.`,
			link: { userId: res.user.id, name: res.user.name, url: linkFor(event, res.token), expiresAt: res.expiresAt, purpose: 'activate' as const }
		};
	},

	reset: async (event) => {
		const { form, actor, ip } = await begin(event);
		const hours = hoursOf(form.get('hours'), 'reset');
		const res = mutate((data) => {
			const u = target(data, form.get('id'));
			if (!u) return { error: 'That account no longer exists.' };
			if (statusOf(u) !== 'active') return { error: statusOf(u) === 'pending' ? 'This account is not activated yet. Send an invitation instead.' : 'Reactivate the account first.' };
			const { token, invitation } = issueInvitation(data, u, { purpose: 'reset', hours, actor });
			audit(data, { actor, action: 'password.reset.started', target: u, detail: `link valid ${hours} h`, ip });
			return { token, user: u, expiresAt: invitation.expiresAt };
		});
		if ('error' in res) return fail(400, { error: res.error });
		return {
			message: `Password reset link for ${res.user.name}. Their current password keeps working until they use it.`,
			link: { userId: res.user.id, name: res.user.name, url: linkFor(event, res.token), expiresAt: res.expiresAt, purpose: 'reset' as const }
		};
	},

	/**
	 * Reset two-factor for someone who lost their phone and recovery codes.
	 * The Game Master confirms their own password first; the account is
	 * signed out everywhere and, if its role requires two-factor, sets it up
	 * again at its next sign-in. Not for your own account (use Your account →
	 * Security).
	 */
	resetMfa: async (event) => {
		const { form, actor, ip } = await begin(event);
		const id = String(form.get('id') ?? '');
		if (id === actor.id) return fail(400, { error: 'Manage your own two-factor sign-in from Your account → Security.', mfaFor: id });
		const who = await confirmIdentity(event, form);
		if (!who.ok) return fail(400, { error: who.error, mfaFor: id });
		const res = mutate((data) => {
			const u = target(data, id);
			if (!u) return { error: 'That account no longer exists.' };
			if (!removeMfa(data, u.id)) return { error: `${u.name} doesn't use two-factor sign-in.` };
			const n = revokeSessions(data, u.id);
			audit(data, { actor, action: 'mfa.reset', target: u, detail: n ? `signed out of ${n} session${n === 1 ? '' : 's'}` : '', ip });
			return { message: `Two-factor sign-in reset for ${u.name}. They sign in with their password${securityPolicy(data).mfa[systemRoleOf(u)] === 'required' ? ' and set up a new authenticator straight away' : ''}.` };
		});
		if ('error' in res) return fail(400, { error: res.error, mfaFor: id });
		return { message: res.message };
	},

	revoke: async (event) => {
		const { form, actor, ip } = await begin(event);
		const res = mutate((data) => {
			const u = target(data, form.get('id'));
			if (!u) return { error: 'That account no longer exists.' };
			const n = revokeInvitations(data, u.id);
			if (!n) return { error: 'There was no open link to revoke.' };
			audit(data, { actor, action: 'invitation.revoked', target: u, ip });
			return { message: `Revoked the link for ${u.name}.` };
		});
		if ('error' in res) return fail(400, { error: res.error });
		return { message: res.message };
	},

	disable: async (event) => {
		const { form, actor, ip } = await begin(event);
		const res = mutate((data) => {
			const u = target(data, form.get('id'));
			if (!u) return { error: 'That account no longer exists.' };
			if (u.id === actor.id) return { error: "You can't disable your own account." };
			if (statusOf(u) === 'disabled') return { error: `${u.name} is already disabled.` };
			if (wouldRemoveLastGameMaster(data, u.id)) return { error: LAST_GM };
			u.status = 'disabled';
			const sessions = revokeSessions(data, u.id);
			revokeInvitations(data, u.id);
			audit(data, { actor, action: 'account.disabled', target: u, detail: sessions ? `signed out of ${sessions} session${sessions === 1 ? '' : 's'}` : '', ip });
			return { message: `Disabled ${u.name}. They were signed out everywhere.` };
		});
		if ('error' in res) return fail(400, { error: res.error });
		return { message: res.message };
	},

	enable: async (event) => {
		const { form, actor, ip } = await begin(event);
		const res = mutate((data) => {
			const u = target(data, form.get('id'));
			if (!u) return { error: 'That account no longer exists.' };
			if (statusOf(u) !== 'disabled') return { error: `${u.name} isn't disabled.` };
			u.status = hasPassword(data, u.id) ? 'active' : 'pending';
			audit(data, { actor, action: 'account.reactivated', target: u, ip });
			return { message: u.status === 'active' ? `Reactivated ${u.name}. They can sign in again.` : `Reactivated ${u.name}. They still need an invitation to set a password.` };
		});
		if ('error' in res) return fail(400, { error: res.error });
		return { message: res.message };
	},

	delete: async (event) => {
		const { form, actor, ip } = await begin(event);
		const res = mutate((data) => {
			const u = target(data, form.get('id'));
			if (!u) return { error: 'That account no longer exists.' };
			if (u.id === actor.id) return { error: "You can't delete your own account." };
			if (wouldRemoveLastGameMaster(data, u.id)) return { error: LAST_GM };
			if (String(form.get('confirm') ?? '').trim().toLowerCase() !== u.handle) return { error: `Type the username ${u.handle} to confirm.` };
			removeAccount(data, u.id);
			audit(data, { actor, action: 'account.deleted', target: u.id, targetName: u.name || u.handle, detail: `@${u.handle}`, ip });
			return { message: `Deleted ${u.name}.` };
		});
		if ('error' in res) return fail(400, { error: res.error, deleting: String(form.get('id') ?? '') });
		return { message: res.message };
	}
};
