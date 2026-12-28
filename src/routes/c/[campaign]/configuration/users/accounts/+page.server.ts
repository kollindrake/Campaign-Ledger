import { error, fail } from '@sveltejs/kit';
import type { RequestEvent } from '@sveltejs/kit';
import { EVERYONE_ID, isPermission, PERMISSIONS, type Permission } from '#lib/permissions';
import type { LedgerData, MemberRole, User } from '#lib/types';
import { canViewDirectory, may } from '#lib/server/access';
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
	protectedAccount,
	removeAccount,
	syncMembership
} from '#lib/server/auth/accounts';
import { expiryChoices } from '#lib/server/auth/config';
import { mfaEnabled, removeMfa } from '#lib/server/auth/mfa';
import { mfaRequirementOf } from '#lib/server/auth/policy';
import { securityPolicy } from '#lib/server/auth/policy';
import { confirmIdentity, needsPassword } from '#lib/server/auth/signin';
import { db } from '#lib/server/store';
import { issueInvitation, openInvitation, revokeInvitations } from '#lib/server/auth/invitations';
import { memberAccess, overrideCount } from '#lib/server/auth/member-access';
import { can, STATUS_LABEL, statusOf, TYPE_LABEL } from '#lib/server/auth/permissions';
import {
	ACCOUNT_TYPES,
	accountBlocked,
	accountType,
	appearanceOf,
	assignedRoles,
	isAccountType,
	isAdministrator,
	isMaster,
	roleBlocked,
	setMemberOverrides,
	setMemberRoles,
	setOverride,
	signInBlocked,
	sortedRoles,
	storedType,
	typeBlocked
} from '#lib/server/auth/roles';
import { clientIp } from '#lib/server/auth/request';
import { revokeSessions } from '#lib/server/auth/sessions';
import { newId } from '#lib/server/auth/tokens';
import { avatarFor, ensureAvatar } from '#lib/server/avatars';

// Campaign Settings → Accounts & Roles → Members. Open to Manage Accounts
// and Manage Roles; everyone else, staff previewing as a player included,
// gets the same 404 as a page that doesn't exist. Every action checks its own
// permission and the rank rule again (see #lib/server/auth/roles), runs
// inside one synchronous write (so its checks can't race another request) and
// is written to the audit log.
//
// Invitation links are shown once, in the response to the action that made
// them; only their hash is stored.

function adminContext(slug: string, viewer: User) {
	const ctx = campaignContext(slug, viewer);
	const accounts = may(viewer, ctx.campaign, 'manage_accounts');
	const roles = may(viewer, ctx.campaign, 'manage_roles');
	if (!accounts && !roles) error(404, 'Not found');
	return { ...ctx, accounts, roles };
}

export const load = ({ params, locals, url }) => {
	const { data, campaign, viewer, accounts, roles } = adminContext(params.campaign, locals.viewer);
	const now = Date.now();
	const users = data.users.map((u) => {
		const inv = openInvitation(data, u.id, now);
		const look = appearanceOf(data, u);
		const blocked = u.id === viewer.id ? 'This is your own account.' : accountBlocked(data, viewer, u);
		return {
			id: u.id,
			username: u.handle,
			name: u.name,
			avatar: avatarFor(data, u.id),
			// contact and sign-in details are for account managers only
			email: accounts ? (u.email ?? '') : '',
			type: accountType(data, u),
			// Operator by the account itself, rather than through a role
			operator: storedType(u) === 'operator_user',
			roleIds: assignedRoles(data, u).map((r) => r.id),
			color: look.color,
			hoist: look.hoist?.id ?? null,
			status: statusOf(u),
			createdAt: u.createdAt ?? null,
			lastLoginAt: accounts ? (u.lastLoginAt ?? null) : null,
			hasPassword: hasPassword(data, u.id),
			mfa: mfaEnabled(data, u.id),
			// why two-factor is required: 'master' (always), 'type' or 'role' (Security settings), 'account' (the switch here), or null
			mfaRequired: mfaRequirementOf(data, u),
			mfaSwitch: !!u.mfaRequired,
			/** why the viewer can't manage this account, or null */
			blocked,
			manageable: accounts && !blocked,
			assignable: roles && (!blocked || (u.id === viewer.id && isMaster(viewer))),
			/** what is set for this member by name, for whoever may see it */
			overrides: roles ? overrideCount(data, viewer, campaign, u) : null,
			/** sign-in links and two-factor resets need more than rank */
			linkBlocked: accounts && !blocked ? signInBlocked(data, viewer, u) : null,
			invite: inv && accounts ? { purpose: inv.purpose, expiresAt: inv.expiresAt } : null,
			self: u.id === viewer.id
		};
	});
	// ?member=: the open member, with their Permissions section
	const wanted = url.searchParams.get('member');
	const open = wanted ? data.users.find((u) => u.id === wanted) : undefined;
	return {
		users,
		open: open?.id ?? null,
		access: roles && open ? memberAccess(data, viewer, campaign, open) : null,
		can: { accounts, roles, types: isAdministrator(data, viewer) },
		types: ACCOUNT_TYPES.map((id) => ({ id, label: TYPE_LABEL[id] })),
		roles: sortedRoles(data)
			.filter((r) => r.id !== EVERYONE_ID)
			.map((r) => ({
				id: r.id,
				name: r.name,
				color: r.color,
				hoist: r.hoist,
				administrator: r.permissions.includes('administrator'),
				/** why the viewer can't give or take it, or null */
				blocked: roleBlocked(data, viewer, r) ?? (r.permissions.some((p) => !can(viewer, p, data)) ? 'It includes permissions you don’t have.' : null)
			})),
		statuses: Object.entries(STATUS_LABEL).map(([id, label]) => ({ id, label })),
		expiry: { choices: choices(), default: securityPolicy(data).inviteHours, resetDefault: securityPolicy(data).resetHours },
		needPassword: needsPassword(locals),
		campaignName: campaign.name
	};
};

const CONFIRM_OPERATOR = 'Operator Users have every permission. Tick the confirmation to go ahead.';

type Ev = RequestEvent<{ campaign: string }>;

async function begin(event: Ev, need: 'accounts' | 'roles' = 'accounts') {
	const viewer = event.locals.viewer;
	if (!adminContext(event.params.campaign, viewer)[need]) error(404, 'Not found');
	const form = await event.request.formData();
	return { form, actor: viewer, ip: clientIp(event) };
}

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

/** The actor as the ledger has them now (their roles may have changed since the request started). */
const fresh = (data: LedgerData, actor: User, need: 'manage_accounts' | 'manage_roles' = 'manage_accounts') => {
	const u = data.users.find((x) => x.id === actor.id);
	return u && can(u, need, data) ? u : null;
};

/**
 * Inside a write: the account `actor` may manage, or why not. Nobody
 * manages their own account here, the Master User, or anyone whose highest
 * role is equal to or above their own, whatever the request says.
 * `signIn`: for handing out sign-in links and resetting two-factor.
 */
function manageable(data: LedgerData, actor: User, id: FormDataEntryValue | null, signIn = false): { user: User } | { error: string } {
	const u = target(data, id);
	if (!u) return { error: 'That account no longer exists.' };
	const me = fresh(data, actor);
	if (!me) return { error: 'You need Manage Accounts.' };
	const blocked = protectedAccount(u) ?? (signIn ? signInBlocked(data, me, u) : accountBlocked(data, me, u));
	return blocked ? { error: blocked } : { user: u };
}

const roleNames = (list: MemberRole[]) => list.map((r) => r.name).join(', ');

export const actions = {
	create: async (event) => {
		const { form, actor, ip } = await begin(event);
		const type = form.get('type') === 'operator_user' ? ('operator_user' as const) : ('standard_user' as const);
		const values = { username: normUsername(form.get('username')), name: normName(form.get('name')), email: normEmail(form.get('email')), type, roleIds: form.getAll('roles').map(String) };
		const hours = hoursOf(form.get('hours'));
		const res = mutate((data) => {
			ensureAuthTables(data);
			const errors = accountProblems(data, values);
			const me = fresh(data, actor);
			if (!me) return { errors: { type: 'You need Manage Accounts.' } };
			const wrongType = typeBlocked(data, me, 'standard_user', type) ?? (type === 'operator_user' && form.get('confirmOperator') !== 'on' ? CONFIRM_OPERATOR : null);
			if (wrongType) errors.type = wrongType;
			else if (form.get('type') === 'master_user') errors.type = 'There is one Master User, created at setup.';
			const user: User = {
				id: newId('u'),
				name: values.name,
				handle: values.username,
				email: values.email,
				accountType: type,
				roleIds: [],
				status: 'pending',
				createdAt: new Date().toISOString(),
				lastLoginAt: null
			};
			let given: MemberRole[] = [];
			if (values.roleIds.length) {
				const r = can(me, 'manage_roles', data) ? setMemberRoles(data, me, user, values.roleIds) : { error: 'You need Manage Roles to give roles.' };
				if ('error' in r) errors.roles = r.error;
				else given = r.added;
			}
			if (Object.keys(errors).length) return { errors };
			data.users.push(ensureAvatar(user));
			syncMembership(data, user);
			const { token, invitation } = issueInvitation(data, user, { purpose: 'activate', hours, actor: me });
			audit(data, { actor: me, action: 'account.created', target: user, detail: `${TYPE_LABEL[type]}${given.length ? ` with ${roleNames(given)}` : ''}, invitation valid ${hours} h`, ip });
			return { token, user, expiresAt: invitation.expiresAt };
		});
		if ('errors' in res) return fail(400, { form: 'create', values, errors: res.errors as Record<string, string> });
		return { message: `Created ${res.user.name}. Send them this invitation link.`, link: { userId: res.user.id, name: res.user.name, url: linkFor(event, res.token), expiresAt: res.expiresAt, purpose: 'activate' as const } };
	},

	/** Username, display name and email. */
	update: async (event) => {
		const { form, actor, ip } = await begin(event);
		const id = String(form.get('id') ?? '');
		const values = { username: normUsername(form.get('username')), name: normName(form.get('name')), email: normEmail(form.get('email')) };
		const res = mutate((data) => {
			const m = manageable(data, actor, id);
			if ('error' in m) return m;
			const u = m.user;
			const errors = accountProblems(data, values, u.id);
			if (Object.keys(errors).length) return { errors };
			const changes: string[] = [];
			if (u.handle !== values.username) changes.push(`username ${u.handle} → ${values.username}`);
			if (u.name !== values.name) changes.push('display name');
			if ((u.email ?? '') !== values.email) changes.push('email');
			if (!changes.length) return { message: 'Nothing changed.' };
			Object.assign(u, { handle: values.username, name: values.name, email: values.email });
			syncMembership(data, u);
			audit(data, { actor, action: 'account.updated', target: u, detail: changes.join(', '), ip });
			return { message: `Saved ${u.name}.` };
		});
		if ('errors' in res) return fail(400, { form: 'update', id, values, errors: res.errors as Record<string, string> });
		if ('error' in res) return fail(403, { error: res.error });
		return { message: res.message };
	},

	/** Standard User or Operator User. Only administrators, only accounts they outrank, and never the Master User. */
	type: async (event) => {
		const { form, actor, ip } = await begin(event);
		const to = form.get('type');
		const res = mutate((data) => {
			const m = manageable(data, actor, form.get('id'));
			if ('error' in m) return m;
			const u = m.user;
			const from = storedType(u);
			if (!isAccountType(to)) return { error: 'Choose an account type.' };
			const blocked = typeBlocked(data, fresh(data, actor)!, from, to);
			if (blocked) return { error: blocked };
			if (from === to) return { message: 'Nothing changed.' };
			if (to === 'operator_user' && form.get('confirmOperator') !== 'on') return { error: CONFIRM_OPERATOR };
			u.accountType = to;
			audit(data, { actor, action: 'account.type-changed', target: u, detail: `${TYPE_LABEL[from]} → ${TYPE_LABEL[to]}`, ip });
			const still = to === 'standard_user' && accountType(data, u) === 'operator_user' ? ' They are still an Operator User through a role with Administrator.' : '';
			return { message: `${u.name} is now ${to === 'operator_user' ? 'an Operator User' : 'a Standard User'}.${still}` };
		});
		if ('error' in res) return fail(403, { error: res.error });
		return { message: res.message };
	},

	/** Give and take roles (Manage Roles). */
	roles: async (event) => {
		const { form, actor, ip } = await begin(event, 'roles');
		const res = mutate((data) => {
			const u = target(data, form.get('id'));
			const me = fresh(data, actor, 'manage_roles');
			if (!u || !me) return { error: 'That account no longer exists.' };
			const before = accountType(data, u);
			const r = setMemberRoles(data, me, u, form.getAll('roles').map(String));
			if ('error' in r) return r;
			if (!r.added.length && !r.removed.length) return { message: 'Nothing changed.' };
			const after = accountType(data, u);
			const detail = [r.added.length ? `added ${roleNames(r.added)}` : '', r.removed.length ? `removed ${roleNames(r.removed)}` : '', before !== after ? `now ${TYPE_LABEL[after]}` : ''].filter(Boolean).join('; ');
			audit(data, { actor: me, action: 'account.roles-changed', target: u, detail, ip });
			return { message: `Saved ${u.name}’s roles.${before !== after ? ` They are now ${after === 'operator_user' ? 'an Operator User' : 'a Standard User'}.` : ''}` };
		});
		if ('error' in res) return fail(403, { error: res.error });
		return { message: res.message };
	},

	/** What this member is allowed or denied by name across the campaign (Manage Roles). `clear` sets everything back to Inherit. */
	permissions: async (event) => {
		const { form, actor, ip } = await begin(event, 'roles');
		const picked = (v: string): Permission[] => (form.get('clear') !== null ? [] : PERMISSIONS.filter((p) => form.get(`p-${p.id}`) === v).map((p) => p.id).filter(isPermission));
		const res = mutate((data) => {
			const u = target(data, form.get('id'));
			const me = fresh(data, actor, 'manage_roles');
			if (!u || !me) return { error: 'That account no longer exists.' };
			const r = setMemberOverrides(data, me, u, picked('allow'), picked('deny'));
			if ('error' in r) return r;
			if (!r.changes.length) return { message: 'Nothing changed.' };
			audit(data, { actor: me, action: 'account.permissions-changed', target: u, detail: `campaign-wide: ${r.changes.join('; ')}`, ip });
			const left = (u.permissionOverrides?.allow.length ?? 0) + (u.permissionOverrides?.deny.length ?? 0);
			return { message: left ? `Saved ${u.name}’s campaign-wide permissions.` : `Cleared ${u.name}’s campaign-wide permissions. Their roles decide again.` };
		});
		if ('error' in res) return fail(403, { error: res.error });
		return { message: res.message };
	},

	/** Set one directory's permissions for this member back to Inherit; changing them is Directory Manager's (the same rule, setOverride). */
	clearDirectory: async (event) => {
		const { form, actor, ip } = await begin(event, 'roles');
		const { campaign, viewer } = adminContext(event.params.campaign, actor);
		const dirId = String(form.get('directory') ?? '');
		if (!canViewDirectory(viewer, campaign, dirId)) return fail(404, { error: 'That directory no longer exists.' });
		const res = mutate((data) => {
			const u = target(data, form.get('id'));
			const me = fresh(data, actor, 'manage_roles');
			if (!u || !me) return { error: 'That account no longer exists.' };
			const r = setOverride(data, me, dirId, { type: 'member', id: u.id }, [], []);
			if ('error' in r) return r;
			audit(data, { actor: me, action: 'directory.permissions-changed', target: u, detail: `${r.directory.name}: ${u.name || u.handle}: inherit everything`, ip });
			return { message: `Cleared ${u.name}’s permissions in ${r.directory.name}.` };
		});
		if ('error' in res) return fail(403, { error: res.error });
		return { message: res.message };
	},

	invite: async (event) => {
		const { form, actor, ip } = await begin(event);
		const hours = hoursOf(form.get('hours'));
		const res = mutate((data) => {
			const m = manageable(data, actor, form.get('id'), true);
			if ('error' in m) return m;
			const u = m.user;
			const status = statusOf(u);
			if (status === 'disabled' || status === 'suspended') return { error: 'Reactivate the account before inviting it.' };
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
			const m = manageable(data, actor, form.get('id'), true);
			if ('error' in m) return m;
			const u = m.user;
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
	 * Whoever resets it confirms their own password first; the account is
	 * signed out everywhere and, if it must use two-factor, sets it up
	 * again at its next sign-in. Not for your own account (use Your account →
	 * Security).
	 */
	resetMfa: async (event) => {
		const { form, actor, ip } = await begin(event);
		const id = String(form.get('id') ?? '');
		if (id === actor.id) return fail(400, { error: 'Manage your own two-factor sign-in from Your account → Security.', mfaFor: id });
		const pre = manageable(db(), actor, id, true);
		if ('error' in pre) return fail(400, { error: pre.error, mfaFor: id });
		const who = await confirmIdentity(event, form);
		if (!who.ok) return fail(400, { error: who.error, mfaFor: id });
		const res = mutate((data) => {
			const m = manageable(data, actor, id, true);
			if ('error' in m) return m;
			const u = m.user;
			// removes the secret and every recovery code
			if (!removeMfa(data, u.id)) return { error: `${u.name} doesn't use two-factor sign-in.` };
			const n = revokeSessions(data, u.id);
			audit(data, { actor, action: 'mfa.reset', target: u, detail: `recovery codes revoked${n ? `; signed out of ${n} session${n === 1 ? '' : 's'}` : ''}`, ip });
			return { message: `Two-factor sign-in reset for ${u.name}; their recovery codes no longer work. They sign in with their password${mfaRequirementOf(data, u) ? ' and set up a new authenticator straight away' : ''}.` };
		});
		if ('error' in res) return fail(400, { error: res.error, mfaFor: id });
		return { message: res.message };
	},

	/** Require 2FA for one account (or stop requiring it). Turning it on signs a not-yet-enrolled account out, so its next sign-in enrols. */
	requireMfa: async (event) => {
		const { form, actor, ip } = await begin(event);
		const on = form.get('required') === 'on';
		const res = mutate((data) => {
			const m = manageable(data, actor, form.get('id'));
			if ('error' in m) return m;
			const u = m.user;
			if (!!u.mfaRequired === on) return { message: 'Nothing changed.' };
			u.mfaRequired = on;
			const ended = on && !mfaEnabled(data, u.id) ? revokeSessions(data, u.id) : 0;
			audit(data, { actor, action: on ? 'mfa.required' : 'mfa.not-required', target: u, detail: ended ? `signed out of ${ended} session${ended === 1 ? '' : 's'} until set up` : '', ip });
			const why = mfaRequirementOf(data, u);
			const still = !on && why ? ` ${why === 'type' ? 'Their account type' : 'One of their roles'} still requires it (Security settings).` : '';
			return { message: on ? `${u.name} must use two-factor sign-in${mfaEnabled(data, u.id) ? '' : ' and will set it up at their next sign-in'}.` : `Two-factor is optional for ${u.name} again.${still}` };
		});
		if ('error' in res) return fail(400, { error: res.error });
		return { message: res.message };
	},

	/** Suspend: blocked for now and signed out everywhere; Reactivate undoes it. */
	suspend: async (event) => {
		const { form, actor, ip } = await begin(event);
		const res = mutate((data) => {
			const m = manageable(data, actor, form.get('id'));
			if ('error' in m) return m;
			const u = m.user;
			if (statusOf(u) === 'suspended' || statusOf(u) === 'disabled') return { error: `${u.name} is already ${statusOf(u)}.` };
			u.status = 'suspended';
			const sessions = revokeSessions(data, u.id);
			revokeInvitations(data, u.id);
			audit(data, { actor, action: 'account.suspended', target: u, detail: sessions ? `signed out of ${sessions} session${sessions === 1 ? '' : 's'}` : '', ip });
			return { message: `Suspended ${u.name}. They were signed out everywhere.` };
		});
		if ('error' in res) return fail(400, { error: res.error });
		return { message: res.message };
	},

	revoke: async (event) => {
		const { form, actor, ip } = await begin(event);
		const res = mutate((data) => {
			const m = manageable(data, actor, form.get('id'));
			if ('error' in m) return m;
			const u = m.user;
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
			const m = manageable(data, actor, form.get('id'));
			if ('error' in m) return m;
			const u = m.user;
			if (statusOf(u) === 'disabled') return { error: `${u.name} is already disabled.` };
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
			const m = manageable(data, actor, form.get('id'));
			if ('error' in m) return m;
			const u = m.user;
			const was = statusOf(u);
			if (was !== 'disabled' && was !== 'suspended') return { error: `${u.name} isn't suspended or disabled.` };
			u.status = hasPassword(data, u.id) ? 'active' : 'pending';
			audit(data, { actor, action: 'account.reactivated', target: u, detail: `was ${was}`, ip });
			return { message: u.status === 'active' ? `Reactivated ${u.name}. They can sign in again.` : `Reactivated ${u.name}. They still need an invitation to set a password.` };
		});
		if ('error' in res) return fail(400, { error: res.error });
		return { message: res.message };
	},

	delete: async (event) => {
		const { form, actor, ip } = await begin(event);
		const res = mutate((data) => {
			const m = manageable(data, actor, form.get('id'));
			if ('error' in m) return m;
			const u = m.user;
			if (String(form.get('confirm') ?? '').trim().toLowerCase() !== u.handle) return { error: `Type the username ${u.handle} to confirm.` };
			removeAccount(data, u.id);
			audit(data, { actor, action: 'account.deleted', target: u.id, targetName: u.name || u.handle, detail: `@${u.handle}`, ip });
			return { message: `Deleted ${u.name}.` };
		});
		if ('error' in res) return fail(400, { error: res.error, deleting: String(form.get('id') ?? '') });
		return { message: res.message };
	}
};
