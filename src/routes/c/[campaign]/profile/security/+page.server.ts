import { fail } from '@sveltejs/kit';
import type { RequestEvent } from '@sveltejs/kit';
import { campaignContext } from '#lib/server/context';
import { db, mutate } from '#lib/server/store';
import { primaryCampaign } from '#lib/server/instance';
import { audit } from '#lib/server/auth/accounts';
import { mfaEnabled, mfaOf, recoveryLeft, regenerateRecoveryCodes, removeMfa } from '#lib/server/auth/mfa';
import { hashPassword, minLength, passwordProblem } from '#lib/server/auth/password';
import { mfaRequiredFor, mfaRequirementOf } from '#lib/server/auth/policy';
import { clientIp } from '#lib/server/auth/request';
import { markAuthenticated, revokeSessions } from '#lib/server/auth/sessions';
import { confirmIdentity, needsPassword } from '#lib/server/auth/signin';

// Your account → Security: password, two-factor sign-in and recovery codes.
// Every change here confirms who you are first (current password, and for
// turning two-factor off a code as well), signs out your other sessions
// where it matters, and is written to the audit log.

const ACTIVITY = new Set(['mfa.required', 'mfa.not-required', 'mfa.replaced', 'auth.signed-in', 'auth.failed', 'auth.locked', 'auth.signed-out', 'password.changed', 'password.reset.completed', 'mfa.enabled', 'mfa.disabled', 'mfa.reset', 'mfa.recovery-used', 'mfa.recovery-regenerated', 'session.revoked', 'session.revoked-others']);

export const load = ({ params, locals, url }) => {
	campaignContext(params.campaign, locals.viewer);
	const data = db();
	const me = locals.user!;
	const m = mfaOf(data, me.id);
	const cred = (data.credentials ?? []).find((c) => c.userId === me.id);
	const activity = (data.auditLog ?? [])
		.filter((a) => a.targetId === me.id && ACTIVITY.has(a.action))
		.slice(-12)
		.reverse()
		.map((a) => ({ id: a.id, at: a.at, action: a.action, detail: a.detail, ip: a.ip, byOther: !!a.actorId && a.actorId !== me.id, actor: a.actorName }));
	const low = Number(url.searchParams.get('low'));
	return {
		mfa: m ? { enabledAt: m.enabledAt, recoveryLeft: recoveryLeft(m), recoveryCreatedAt: m.recoveryCreatedAt } : null,
		mfaRequired: mfaRequirementOf(data, me),
		passwordChangedAt: cred?.updatedAt ?? null,
		minLength: minLength(!!m),
		needPassword: needsPassword(locals),
		low: Number.isFinite(low) && url.searchParams.has('low') ? low : null,
		activity
	};
};

function begin(event: RequestEvent) {
	campaignContext(event.params.campaign!, event.locals.viewer);
	return { me: event.locals.user!, ip: clientIp(event) };
}

export const actions = {
	/** Change your password: the current one is always asked for. Signs out your other sessions. */
	password: async (event) => {
		const { me, ip } = begin(event);
		const form = await event.request.formData();
		// the new password's rules first, so a fixable mistake doesn't use up a one-time code
		const password = String(form.get('password') ?? '');
		const data = db();
		const problem = passwordProblem(password, String(form.get('confirm') ?? ''), { username: me.handle, name: me.name, email: me.email, mfa: mfaEnabled(data, me.id) });
		if (problem) return fail(400, { form: 'password', errors: { [problem.includes("don't match") ? 'confirm' : 'password']: problem } as Record<string, string> });
		const who = await confirmIdentity(event, form, { alwaysPassword: true, code: true });
		if (!who.ok) return fail(400, { form: 'password', errors: { [who.field]: who.error } as Record<string, string> });
		if (password === String(form.get('current') ?? '')) return fail(400, { form: 'password', errors: { password: 'Choose a password different from your current one.' } as Record<string, string> });
		const passwordHash = await hashPassword(password);
		const ended = mutate((d) => {
			const now = new Date().toISOString();
			d.credentials = d.credentials.filter((c) => c.userId !== me.id);
			d.credentials.push({ userId: me.id, passwordHash, updatedAt: now });
			const n = revokeSessions(d, me.id, event.locals.sessionId);
			markAuthenticated(d, event.locals.sessionId);
			audit(d, { actor: me, action: 'password.changed', target: me, detail: n ? `own password; signed out ${n} other session${n === 1 ? '' : 's'}` : 'own password', ip });
			return n;
		});
		return { form: 'password', saved: ended ? `Password changed. Your ${ended} other session${ended === 1 ? ' was' : 's were'} signed out.` : 'Password changed.' };
	},

	/** Turn two-factor off (not allowed when your role requires it). Needs your password and a code. */
	disableMfa: async (event) => {
		const { me, ip } = begin(event);
		const form = await event.request.formData();
		if (mfaRequiredFor(db(), me)) return fail(400, { form: 'disable', errors: { code: 'Two-factor sign-in is required for your account, so it stays on.' } as Record<string, string> });
		const who = await confirmIdentity(event, form, { alwaysPassword: true, code: true });
		if (!who.ok) return fail(400, { form: 'disable', errors: { [who.field]: who.error } as Record<string, string> });
		mutate((d) => {
			if (!removeMfa(d, me.id)) return;
			const n = revokeSessions(d, me.id, event.locals.sessionId);
			const s = d.sessions.find((x) => x.id === event.locals.sessionId);
			if (s) s.mfa = false;
			audit(d, { actor: me, action: 'mfa.disabled', target: me, detail: n ? `own account; signed out ${n} other session${n === 1 ? '' : 's'}` : 'own account', ip });
		});
		return { form: 'disable', saved: 'Two-factor sign-in is off. Your password alone now signs you in.' };
	},

	/** New recovery codes; the old ones stop working. */
	regenerate: async (event) => {
		const { me, ip } = begin(event);
		const form = await event.request.formData();
		const who = await confirmIdentity(event, form, { alwaysPassword: true, code: true });
		if (!who.ok) return fail(400, { form: 'regenerate', errors: { [who.field]: who.error } as Record<string, string> });
		const codes = mutate((d) => {
			const c = regenerateRecoveryCodes(d, me.id);
			if (c) audit(d, { actor: me, action: 'mfa.recovery-regenerated', target: me, detail: 'the previous codes no longer work', ip });
			return c;
		});
		if (!codes) return fail(400, { form: 'regenerate', errors: { current: 'Set up two-factor sign-in first.' } as Record<string, string> });
		return { form: 'regenerate', recoveryCodes: codes, campaign: primaryCampaign(db())?.name ?? 'Campaign Ledger' };
	}
};
