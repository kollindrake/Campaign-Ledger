import { fail, redirect } from '@sveltejs/kit';
import { db, mutate } from '#lib/server/store';
import { campaignBase, primaryCampaign } from '#lib/server/instance';
import { audit } from '#lib/server/auth/accounts';
import { verifyMfa } from '#lib/server/auth/mfa';
import { statusOf } from '#lib/server/auth/permissions';
import { clientIp } from '#lib/server/auth/request';
import { challengeMiss, completeSignIn, endChallenge, noteFailure, readChallenge, signInWait } from '#lib/server/auth/signin';
import { waitMessage } from '#lib/server/auth/throttle';

// The second step of signing in for accounts with two-factor: a code from
// the authenticator app, or one of the recovery codes. Reached only with the
// short-lived challenge cookie set after the right password.

export const load = ({ cookies, locals }) => {
	if (locals.user) redirect(303, campaignBase(db()));
	const c = readChallenge(cookies);
	if (!c) redirect(303, '/login?done=mfa');
	return { campaign: primaryCampaign(db())?.name ?? 'Campaign Ledger' };
};

export const actions = {
	default: async (event) => {
		const { cookies } = event;
		const c = readChallenge(cookies);
		if (!c) redirect(303, '/login?done=mfa');
		const ip = clientIp(event);
		const data = db();
		const user = data.users.find((u) => u.id === c.userId);
		if (!user || statusOf(user) !== 'active') {
			endChallenge(cookies, c.id);
			redirect(303, '/login?done=mfa');
		}
		const wait = signInWait(data, { user, ip });
		if (wait) return fail(429, { error: waitMessage(wait) });
		const form = await event.request.formData();
		const code = String(form.get('code') ?? '').slice(0, 64);
		if (!code.trim()) return fail(400, { error: 'Enter the code from your authenticator app.' });

		const res = mutate((d) => {
			const r = verifyMfa(d, user, code);
			if (r.ok && r.method === 'recovery') audit(d, { actor: user, action: 'mfa.recovery-used', target: user, detail: `${r.remaining} recovery code${r.remaining === 1 ? '' : 's'} left`, ip });
			if (!r.ok) noteFailure(d, { user, ip, what: r.reason === 'unreadable' ? 'authenticator secret unreadable (encryption key changed?)' : 'wrong two-factor code' });
			return r;
		}, { tracked: 'two-factor code' });
		if (!res.ok) {
			if (res.reason === 'unreadable') console.error('[auth] a two-factor secret could not be decrypted. Was LEDGER_SECRET_KEY or the key file changed? Recovery codes still work.');
			if (!challengeMiss(c.id)) {
				endChallenge(cookies, c.id);
				redirect(303, '/login?done=mfa');
			}
			return fail(400, {
				error:
					res.reason === 'replay'
						? 'That code was just used. Wait for the next one.'
						: res.reason === 'unreadable'
							? "Authenticator codes can't be checked right now. Use a recovery code, or ask a campaign administrator."
							: "That code isn't right. Check your authenticator app and try again."
			});
		}
		endChallenge(cookies, c.id);
		completeSignIn(event, user, res.method);
		// running low on recovery codes: straight to where new ones are made
		const base = campaignBase(db());
		redirect(303, res.method === 'recovery' && res.remaining <= 3 && base !== '/' ? `${base}/profile/security?low=${res.remaining}` : c.next);
	}
};
