import { fail, redirect } from '@sveltejs/kit';
import type { User } from '#lib/types';
import { db, mutate } from '#lib/server/store';
import { campaignBase, primaryCampaign } from '#lib/server/instance';
import { audit } from '#lib/server/auth/accounts';
import { confirmEnrollment, mfaEnabled, mfaOf, removeMfa, resumeEnrollment, startEnrollment } from '#lib/server/auth/mfa';
import { mfaRequiredFor } from '#lib/server/auth/policy';
import { landingFor } from '#lib/server/auth/landing';
import { clientIp } from '#lib/server/auth/request';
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

/** On to the page they were trying to reach, when they may open it; else to Your account → Security. */
const afterSetup = (user: User, next: unknown) => (typeof next === 'string' && next ? landingFor(db(), user, next) : profileUrl());

export const load = async ({ locals, url }) => {
	const user = locals.user!;
	const data = db();
	const required = mfaRequiredFor(data, user);
	const next = afterSetup(user, url.searchParams.get('next'));
	const replace = url.searchParams.get('replace') === '1' && mfaEnabled(data, user.id);
	if (mfaEnabled(data, user.id) && !replace) return { campaign: issuer(), done: true as const, required, replace, next, enrollment: null, needPassword: false };
	const enrollment = await startEnrollment(user, issuer());
	// replacing the app is a sensitive change: password and a code from the old app, every time
	return { campaign: issuer(), done: false as const, required, replace, next, enrollment, needPassword: replace || needsPassword(locals) };
};

export const actions = {
	default: async (event) => {
		const user = event.locals.user!;
		const ip = clientIp(event);
		const form = await event.request.formData();
		const token = String(form.get('token') ?? '');
		const enrollment = await resumeEnrollment(token, user, issuer());
		if (!enrollment) return fail(400, { error: 'This setup expired. A new QR code is shown below; scan it again.', field: 'code', enrollment: null });
		const replace = form.get('replace') === '1' && mfaEnabled(db(), user.id);
		// the old app's code arrives as "oldCode"; confirmIdentity reads "code"
		const check = new FormData();
		check.set('current', String(form.get('current') ?? ''));
		check.set('code', String(form.get('oldCode') ?? ''));
		const who = await confirmIdentity(event, check, replace ? { alwaysPassword: true, code: true } : {});
		if (!who.ok) return fail(400, { error: who.error, field: who.field === 'code' ? 'oldCode' : who.field, enrollment });
		const res = mutate((d) => {
			// replacing: the new app must work before the old one is dropped
			const old = replace ? mfaOf(d, user.id) : null;
			if (old) removeMfa(d, user.id);
			const r = confirmEnrollment(d, user, token, String(form.get('code') ?? ''));
			if (!r.ok) {
				if (old) d.mfa.push(old);
				if (r.error === 'code') noteFailure(d, { user, ip, what: 'wrong code during two-factor setup' });
				return r;
			}
			markAuthenticated(d, event.locals.sessionId, { mfa: true });
			// other sessions didn't pass the new second factor: sign them out
			const ended = revokeSessions(d, user.id, event.locals.sessionId);
			const signedOut = ended ? `; signed out ${ended} other session${ended === 1 ? '' : 's'}` : '';
			audit(d, { actor: user, action: old ? 'mfa.replaced' : 'mfa.enabled', target: user, detail: old ? `new authenticator app; old app and recovery codes no longer work${signedOut}` : `authenticator app${signedOut}`, ip });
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
		return { recoveryCodes: res.recoveryCodes, next: afterSetup(user, form.get('next')) };
	}
};
