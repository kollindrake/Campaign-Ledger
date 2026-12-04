import { fail, redirect } from '@sveltejs/kit';
import { db, mutate } from '#lib/server/store';
import { campaignBase, primaryCampaign } from '#lib/server/instance';
import { audit } from '#lib/server/auth/accounts';
import { confirmEnrollment, mfaEnabled, resumeEnrollment, startEnrollment } from '#lib/server/auth/mfa';
import { mfaRequiredFor } from '#lib/server/auth/policy';
import { clientIp, safeNext } from '#lib/server/auth/request';
import { markAuthenticated, revokeSessions } from '#lib/server/auth/sessions';
import { confirmIdentity, needsPassword, noteFailure } from '#lib/server/auth/signin';

// Set up two-factor sign-in: scan the QR code (or type the key), confirm
// with a code, save the recovery codes. Accounts whose role requires
// two-factor are sent here after signing in and can open nothing else until
// it's done. Nothing is stored until the first code is confirmed.

const issuer = () => (primaryCampaign(db())?.name ?? 'Campaign Ledger').replace(/:/g, ' ').slice(0, 60);
const profileUrl = () => {
	const base = campaignBase(db());
	return base === '/' ? '/' : `${base}/profile/security`;
};

export const load = async ({ locals, url }) => {
	const user = locals.user!;
	const data = db();
	const required = mfaRequiredFor(data, user);
	const next = safeNext(url.searchParams.get('next'), profileUrl());
	if (mfaEnabled(data, user.id)) return { campaign: issuer(), done: true as const, required, next, enrollment: null, needPassword: false };
	const enrollment = await startEnrollment(user, issuer());
	return { campaign: issuer(), done: false as const, required, next, enrollment, needPassword: needsPassword(locals) };
};

export const actions = {
	default: async (event) => {
		const user = event.locals.user!;
		const ip = clientIp(event);
		const form = await event.request.formData();
		const token = String(form.get('token') ?? '');
		const enrollment = await resumeEnrollment(token, user, issuer());
		if (!enrollment) return fail(400, { error: 'This setup expired. A new QR code is shown below; scan it again.', field: 'code', enrollment: null });
		const who = await confirmIdentity(event, form);
		if (!who.ok) return fail(400, { error: who.error, field: who.field, enrollment });
		const res = mutate((d) => {
			const r = confirmEnrollment(d, user, token, String(form.get('code') ?? ''));
			if (!r.ok) {
				if (r.error === 'code') noteFailure(d, { user, ip, what: 'wrong code during two-factor setup' });
				return r;
			}
			markAuthenticated(d, event.locals.sessionId, { mfa: true });
			// other sessions didn't pass the second factor: sign them out
			const ended = revokeSessions(d, user.id, event.locals.sessionId);
			audit(d, { actor: user, action: 'mfa.enabled', target: user, detail: ended ? `authenticator app; signed out ${ended} other session${ended === 1 ? '' : 's'}` : 'authenticator app', ip });
			return r;
		});
		if (!res.ok) {
			if (res.error === 'enabled') redirect(303, profileUrl());
			return fail(400, {
				error: res.error === 'expired' ? 'This setup expired. Scan the new QR code below.' : "That code isn't right. Check the time on your phone is set automatically, then try the newest code.",
				field: 'code',
				enrollment: res.error === 'expired' ? null : enrollment
			});
		}
		return { recoveryCodes: res.recoveryCodes, next: safeNext(form.get('next'), profileUrl()) };
	}
};
