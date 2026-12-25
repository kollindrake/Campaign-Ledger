import { error, fail } from '@sveltejs/kit';
import { EVERYONE_ID } from '#lib/permissions';
import type { AccountType, LedgerData, MfaRequirement } from '#lib/types';
import { campaignContext } from '#lib/server/context';
import { db, mutate } from '#lib/server/store';
import { audit } from '#lib/server/auth/accounts';
import { canManageSecurity, statusOf, TYPE_LABEL } from '#lib/server/auth/permissions';
import { ACCOUNT_TYPES, accountType, sortedRoles } from '#lib/server/auth/roles';
import { isPreviewing } from '#lib/server/view-mode';
import { defaultPolicy, LIMITS, mfaRequiredFor, saveSecuritySettings, securityPolicy, type SecurityPolicy } from '#lib/server/auth/policy';
import { mfaEnabled } from '#lib/server/auth/mfa';
import { clientIp } from '#lib/server/auth/request';
import { revokeSessions } from '#lib/server/auth/sessions';
import { RULES } from '#lib/server/auth/throttle';
import { confirmIdentity, needsPassword } from '#lib/server/auth/signin';

// Campaign Settings → Accounts & Roles → Security: an ownership control, so
// the Master User only. Two-factor requirements by account type and by role,
// session limits, link lifetimes and audit retention. Saving asks for the
// Master User's password (unless confirmed in the last ten minutes) and is
// written to the audit log.

function guard(slug: string, viewer: App.Locals['viewer']) {
	const ctx = campaignContext(slug, viewer);
	if (!canManageSecurity(viewer) || isPreviewing()) error(404, 'Not found');
	return ctx;
}

export const load = ({ params, locals }) => {
	const { data } = guard(params.campaign, locals.viewer);
	const active = data.users.filter((u) => statusOf(u) === 'active');
	return {
		policy: securityPolicy(data),
		defaults: defaultPolicy(),
		limits: LIMITS,
		types: ACCOUNT_TYPES.map((t) => {
			const of = active.filter((u) => accountType(data, u) === t);
			return { id: t, label: TYPE_LABEL[t], active: of.length, enrolled: of.filter((u) => mfaEnabled(data, u.id)).length };
		}),
		roles: sortedRoles(data)
			.filter((r) => r.id !== EVERYONE_ID)
			.map((r) => {
				const of = active.filter((u) => u.roleIds?.includes(r.id));
				return { id: r.id, label: r.name, required: !!r.requireMfa, active: of.length, enrolled: of.filter((u) => mfaEnabled(data, u.id)).length };
			}),
		rules: RULES,
		needPassword: needsPassword(locals)
	};
};

const describe = (p: SecurityPolicy) =>
	[
		...ACCOUNT_TYPES.map((t) => `${TYPE_LABEL[t]} two-factor ${p.mfa[t]}`),
		`idle ${p.sessionIdleHours} h`,
		`lifetime ${p.sessionDays} d`,
		`invitations ${p.inviteHours} h`,
		`resets ${p.resetHours} h`,
		`audit ${p.auditRetentionDays} d`
	];

/** Active accounts that must use two-factor and haven't set it up. */
const mustEnrol = (d: LedgerData) => d.users.filter((u) => statusOf(u) === 'active' && mfaRequiredFor(d, u) && !mfaEnabled(d, u.id)).map((u) => u.id);

export const actions = {
	default: async (event) => {
		guard(event.params.campaign, event.locals.viewer);
		const form = await event.request.formData();
		const who = await confirmIdentity(event, form);
		if (!who.ok) return fail(400, { error: who.error });
		const errors: Record<string, string> = {};
		const n = (k: keyof typeof LIMITS, scale = 1) => {
			const v = Number(form.get(k)) * scale;
			const { min, max } = LIMITS[k];
			if (!Number.isFinite(v) || v < min || v > max) errors[k] = `Use a number from ${min / scale} to ${max / scale}.`;
			return Math.round(v);
		};
		const req = (r: AccountType): MfaRequirement => (form.get(`mfa-${r}`) === 'required' ? 'required' : 'optional');
		const next: SecurityPolicy = {
			mfa: { master_user: 'required', operator_user: req('operator_user'), standard_user: req('standard_user') },
			sessionIdleHours: n('sessionIdleHours'),
			sessionDays: n('sessionDays'),
			inviteHours: n('inviteHours'),
			resetHours: n('resetHours'),
			auditRetentionDays: n('auditRetentionDays')
		};
		if (Object.keys(errors).length) return fail(400, { errors });
		const actor = event.locals.user!;
		mutate((d) => {
			const prev = securityPolicy(d);
			const without = new Set(mustEnrol(d));
			const before = describe(prev);
			saveSecuritySettings(d, { ...next, updatedAt: new Date().toISOString(), updatedBy: actor.id });
			const changed = describe(next).filter((x, i) => x !== before[i]);
			for (const r of d.roles) {
				const on = r.id !== EVERYONE_ID && form.get(`role-${r.id}`) === 'required';
				if (!!r.requireMfa === on) continue;
				r.requireMfa = on;
				changed.push(`${r.name} two-factor ${on ? 'required' : 'optional'}`);
			}
			if (changed.length) audit(d, { actor, action: 'security.settings-changed', detail: changed.join(', '), ip: clientIp(event) });
			// accounts that must now use two-factor and don't: signed out, and they enrol at their next sign-in
			for (const id of mustEnrol(d)) if (!without.has(id)) revokeSessions(d, id);
		});
		const unenrolled = mustEnrol(db()).length;
		return { saved: `Security settings saved.${unenrolled ? ` ${unenrolled} account${unenrolled === 1 ? '' : 's'} will be asked to set up two-factor sign-in on their next visit.` : ''}` };
	}
};
