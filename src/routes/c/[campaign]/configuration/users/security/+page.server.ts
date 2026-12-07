import { error, fail } from '@sveltejs/kit';
import type { MfaRequirement, SystemRole } from '#lib/types';
import { campaignContext } from '#lib/server/context';
import { db, mutate } from '#lib/server/store';
import { audit } from '#lib/server/auth/accounts';
import { can, ROLE_LABEL, ROLES, systemRoleOf, statusOf } from '#lib/server/auth/permissions';
import { defaultPolicy, LIMITS, saveSecuritySettings, securityPolicy, type SecurityPolicy } from '#lib/server/auth/policy';
import { mfaEnabled } from '#lib/server/auth/mfa';
import { clientIp } from '#lib/server/auth/request';
import { revokeSessions } from '#lib/server/auth/sessions';
import { RULES } from '#lib/server/auth/throttle';
import { confirmIdentity, needsPassword } from '#lib/server/auth/signin';

// Campaign Settings → User Management → Security. Campaign Owner only
// (security.manage): only the Campaign Owner. Two-factor requirements by role, session limits, link
// lifetimes and audit retention. Saving asks for the Game Master's password
// (unless confirmed in the last ten minutes) and is written to the audit log.

function guard(slug: string, viewer: App.Locals['viewer']) {
	const ctx = campaignContext(slug, viewer);
	if (ctx.role !== 'gm' || !can(viewer, 'security.manage')) error(404, 'Not found');
	return ctx;
}

export const load = ({ params, locals }) => {
	const { data } = guard(params.campaign, locals.viewer);
	const active = data.users.filter((u) => statusOf(u) === 'active');
	return {
		policy: securityPolicy(data),
		defaults: defaultPolicy(),
		limits: LIMITS,
		roles: ROLES.map((r) => {
			const of = active.filter((u) => systemRoleOf(u) === r);
			return { id: r, label: ROLE_LABEL[r], active: of.length, enrolled: of.filter((u) => mfaEnabled(data, u.id)).length };
		}),
		rules: RULES,
		needPassword: needsPassword(locals)
	};
};

const describe = (p: SecurityPolicy) =>
	[
		...ROLES.map((r) => `${ROLE_LABEL[r]} two-factor ${p.mfa[r]}`),
		`idle ${p.sessionIdleHours} h`,
		`lifetime ${p.sessionDays} d`,
		`invitations ${p.inviteHours} h`,
		`resets ${p.resetHours} h`,
		`audit ${p.auditRetentionDays} d`
	];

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
		const req = (r: SystemRole): MfaRequirement => (form.get(`mfa-${r}`) === 'required' ? 'required' : 'optional');
		const next: SecurityPolicy = {
			mfa: { campaign_owner: 'required', game_master: req('game_master'), assistant_game_master: req('assistant_game_master'), player: req('player') },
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
			const before = describe(prev);
			saveSecuritySettings(d, { ...next, updatedAt: new Date().toISOString(), updatedBy: actor.id });
			const changed = describe(next).filter((x, i) => x !== before[i]);
			if (changed.length) audit(d, { actor, action: 'security.settings-changed', detail: changed.join(', '), ip: clientIp(event) });
			// a role that now requires two-factor: its accounts without it are signed out, and enrol at their next sign-in
			for (const r of ROLES) {
				if (next.mfa[r] !== 'required' || prev.mfa[r] === 'required') continue;
				for (const u of d.users) if (systemRoleOf(u) === r && !mfaEnabled(d, u.id)) revokeSessions(d, u.id);
			}
		});
		const unenrolled = ROLES.filter((r) => next.mfa[r] === 'required').flatMap((r) =>
			db().users.filter((u) => statusOf(u) === 'active' && systemRoleOf(u) === r && !mfaEnabled(db(), u.id))
		).length;
		return { saved: `Security settings saved.${unenrolled ? ` ${unenrolled} account${unenrolled === 1 ? '' : 's'} will be asked to set up two-factor sign-in on their next visit.` : ''}` };
	}
};
