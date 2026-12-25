import { fail, redirect } from '@sveltejs/kit';
import { changed, db, mutate } from '#lib/server/store';
import { primaryCampaign } from '#lib/server/instance';
import { publicLoginLook } from '#lib/server/login-page';
import { findByLogin, ownerExists, normUsername } from '#lib/server/auth/accounts';
import { gmSetupEnabled } from '#lib/server/auth/config';
import { mfaEnabled } from '#lib/server/auth/mfa';
import { burnVerify, hashPassword, needsRehash, verifyPassword } from '#lib/server/auth/password';
import { limits } from '#lib/server/auth/rate-limit';
import { clientIp, safeNext } from '#lib/server/auth/request';
import { landingFor } from '#lib/server/auth/landing';
import { endSession, SESSION_COOKIE } from '#lib/server/auth/sessions';
import { completeSignIn, endChallenge, noteFailure, signInWait, startChallenge } from '#lib/server/auth/signin';
import { waitMessage } from '#lib/server/auth/throttle';
import { statusOf } from '#lib/server/auth/permissions';

// Sign in with username (or email) and password; accounts with two-factor
// go on to /login/mfa. The same message answers an unknown account and a
// wrong password, both take the same time, and both count towards the same
// progressive limits (see #lib/server/auth/throttle).

export const load = ({ locals, url }) => {
	if (locals.user) redirect(303, landingFor(db(), locals.user, url.searchParams.get('next')));
	const data = db();
	// One deployment serves one campaign, so the sign-in page always shows the
	// primary campaign's look, whatever `next` says (redirects ignore the look).
	const campaign = primaryCampaign(data);
	return {
		campaign: campaign?.name ?? 'Campaign Ledger',
		look: publicLoginLook(data, campaign),
		// only while setup is on and there is no Master User yet
		setupLink: gmSetupEnabled() && !ownerExists(data),
		next: safeNext(url.searchParams.get('next'), ''),
		notice: url.searchParams.get('done')
	};
};

const MISMATCH = "That username and password don't match. Check them and try again.";

export const actions = {
	default: async (event) => {
		const { request, cookies, url } = event;
		const form = await request.formData();
		const login = normUsername(form.get('login')).slice(0, 254);
		// never truncated: an over-long password is simply wrong
		const raw = String(form.get('password') ?? '');
		const password = raw.length > 1024 ? '' : raw;
		const ip = clientIp(event);
		const values = { login };

		const data = db();
		const user = findByLogin(data, login) ?? null;
		const waitVolume = limits.loginIp.hit(ip);
		const wait = waitVolume || signInWait(data, { user, login, ip });
		if (wait) return fail(429, { values, error: waitMessage(wait) });
		if (!login || !raw) return fail(400, { values, error: 'Enter your username and password.' });

		const cred = user && (data.credentials ?? []).find((c) => c.userId === user.id);
		if (!user || !cred) {
			await burnVerify(password);
			// a pending account (no password yet) counts like a known one
			mutate((d) => noteFailure(d, { user, login, ip, what: 'unknown account or no password' }), { tracked: 'sign-in failure' });
			return fail(400, { values, error: MISMATCH });
		}
		if (!(await verifyPassword(password, cred.passwordHash))) {
			mutate((d) => noteFailure(d, { user, ip, what: 'wrong password' }), { tracked: 'sign-in failure' });
			return fail(400, { values, error: MISMATCH });
		}
		// the password was right: now it's safe to say why the account can't sign in
		const fresh = db().users.find((u) => u.id === user.id);
		if (!fresh || statusOf(fresh) === 'disabled') return fail(403, { values, error: 'This account is disabled. Contact a campaign administrator.' });
		if (statusOf(fresh) === 'suspended') return fail(403, { values, error: 'This account is suspended. Contact a campaign administrator.' });
		if (statusOf(fresh) !== 'active') return fail(403, { values, error: 'This account is not activated yet. Use the invitation link a campaign administrator sent you.' });

		if (needsRehash(cred.passwordHash)) {
			const h = await hashPassword(password);
			mutate(
				(d) => {
					const c = d.credentials.find((x) => x.userId === fresh.id);
					if (c) Object.assign(c, { passwordHash: h, updatedAt: new Date().toISOString() });
					if (c) changed('credentials', c);
				},
				{ tracked: 'rehash password' }
			);
		}
		const next = landingFor(db(), fresh, form.get('next'));
		// a new session id on every sign-in (no fixation); end any old one in this browser
		endSession(cookies.get(SESSION_COOKIE));
		if (mfaEnabled(db(), fresh.id)) {
			startChallenge(cookies, url, fresh.id, next);
			redirect(303, '/login/mfa');
		}
		endChallenge(cookies);
		completeSignIn(event, fresh, 'password');
		redirect(303, next);
	}
};
