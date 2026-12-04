import { fail, redirect } from '@sveltejs/kit';
import { db, mutate } from '#lib/server/store';
import { primaryCampaign } from '#lib/server/instance';
import { findByLogin, gameMasterExists, normUsername } from '#lib/server/auth/accounts';
import { gmSetupEnabled } from '#lib/server/auth/config';
import { burnVerify, hashPassword, needsRehash, verifyPassword } from '#lib/server/auth/password';
import { limits, waitMessage } from '#lib/server/auth/rate-limit';
import { clientIp, safeNext } from '#lib/server/auth/request';
import { endSession, SESSION_COOKIE, sessionCookieOptions, startSession } from '#lib/server/auth/sessions';
import { statusOf } from '#lib/server/auth/permissions';

// Sign in with username (or email) and password. The same message answers
// an unknown account and a wrong password, and both take the same time.

export const load = ({ locals, url }) => {
	if (locals.user) redirect(303, safeNext(url.searchParams.get('next')));
	const data = db();
	return {
		campaign: primaryCampaign(data)?.name ?? 'Campaign Ledger',
		// only while setup is on and there is no Game Master yet
		setupLink: gmSetupEnabled() && !gameMasterExists(data),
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
		const password = String(form.get('password') ?? '').slice(0, 1024);
		const next = safeNext(form.get('next'));
		const ip = clientIp(event);
		const values = { login };

		const data = db();
		const user = findByLogin(data, login);
		// failures count per account, whether it was named by username or email
		const key = user ? `u:${user.id}` : `l:${login}`;
		const waitIp = limits.loginIp.hit(ip);
		const waitAccount = limits.loginAccount.blocked(key);
		if (waitIp || waitAccount) return fail(429, { values, error: waitMessage(waitIp || waitAccount) });
		if (!login || !password) return fail(400, { values, error: 'Enter your username and password.' });

		const cred = user && (data.credentials ?? []).find((c) => c.userId === user.id);
		if (!user || !cred) {
			await burnVerify(password);
			limits.loginAccount.hit(key);
			return fail(400, { values, error: MISMATCH });
		}
		if (!(await verifyPassword(password, cred.passwordHash))) {
			limits.loginAccount.hit(key);
			return fail(400, { values, error: MISMATCH });
		}
		// the password was right: now it's safe to say why the account can't sign in
		const fresh = db().users.find((u) => u.id === user.id);
		if (!fresh || statusOf(fresh) === 'disabled') return fail(403, { values, error: 'This account is disabled. Contact your Game Master.' });
		if (statusOf(fresh) !== 'active') return fail(403, { values, error: 'This account is not activated yet. Use the invitation link from your Game Master.' });
		limits.loginAccount.reset(key);

		if (needsRehash(cred.passwordHash)) {
			const h = await hashPassword(password);
			mutate((d) => {
				const c = d.credentials.find((x) => x.userId === fresh.id);
				if (c) Object.assign(c, { passwordHash: h, updatedAt: new Date().toISOString() });
			});
		}
		// a new session id on every sign-in (no fixation); end any old one in this browser
		endSession(cookies.get(SESSION_COOKIE));
		const { token, maxAge } = startSession(fresh, { ip, userAgent: request.headers.get('user-agent') });
		cookies.set(SESSION_COOKIE, token, sessionCookieOptions(url, maxAge));
		redirect(303, next);
	}
};
