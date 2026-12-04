import { fail, redirect } from '@sveltejs/kit';
import { db, mutate } from '#lib/server/store';
import { primaryCampaign } from '#lib/server/instance';
import { audit, ensureAuthTables } from '#lib/server/auth/accounts';
import { INVITE_PROBLEM, lookupInvitation, revokeInvitations } from '#lib/server/auth/invitations';
import { hashPassword, minLength, passwordProblem } from '#lib/server/auth/password';
import { mfaEnabled } from '#lib/server/auth/mfa';
import { ROLE_LABEL, systemRoleOf } from '#lib/server/auth/permissions';
import { limits, waitMessage } from '#lib/server/auth/rate-limit';
import { clientIp } from '#lib/server/auth/request';
import { revokeSessions } from '#lib/server/auth/sessions';

// An invitation (or password reset) link: /invite/<token>.
// 1. validate the link, 2. show the account it is for, 3. the player chooses
// a password, 4. the account becomes active, 5. the link stops working,
// 6. on to sign in. Opening and submitting links is rate limited per address.

const NO_LEAK = { 'referrer-policy': 'no-referrer', 'cache-control': 'no-store' };

export const load = (event) => {
	event.setHeaders(NO_LEAK);
	const campaign = primaryCampaign(db())?.name ?? 'Campaign Ledger';
	const wait = limits.invite.hit(clientIp(event));
	if (wait) return { campaign, problem: waitMessage(wait), account: null, purpose: null, minLength: minLength() };
	const found = lookupInvitation(event.params.token);
	if (!found.ok) return { campaign, problem: INVITE_PROBLEM[found.reason], account: null, purpose: null, minLength: minLength() };
	const u = found.user;
	return {
		campaign,
		problem: null,
		purpose: found.invitation.purpose,
		expiresAt: found.invitation.expiresAt,
		minLength: minLength(mfaEnabled(db(), u.id)),
		account: { username: u.handle, name: u.name, email: u.email ?? '', role: ROLE_LABEL[systemRoleOf(u)] }
	};
};

export const actions = {
	default: async (event) => {
		event.setHeaders(NO_LEAK);
		const ip = clientIp(event);
		const wait = limits.invite.hit(ip);
		if (wait) return fail(429, { errors: {} as Record<string, string>, error: waitMessage(wait) });
		const token = event.params.token;
		const found = lookupInvitation(token);
		if (!found.ok) return fail(400, { errors: {} as Record<string, string>, error: INVITE_PROBLEM[found.reason] });
		const form = await event.request.formData();
		const password = String(form.get('password') ?? '');
		const p = passwordProblem(password, String(form.get('confirm') ?? ''), { username: found.user.handle, name: found.user.name, email: found.user.email, mfa: mfaEnabled(db(), found.user.id) });
		if (p) return fail(400, { errors: { [p.includes("don't match") ? 'confirm' : 'password']: p } as Record<string, string>, error: null });

		const passwordHash = await hashPassword(password);
		const outcome = mutate((data) => {
			ensureAuthTables(data);
			// look again inside the write: the link may have been used or revoked meanwhile
			const again = lookupInvitation(token, Date.now(), data);
			if (!again.ok) return { error: INVITE_PROBLEM[again.reason] };
			const now = new Date().toISOString();
			const { invitation, user } = again;
			invitation.usedAt = now;
			revokeInvitations(data, user.id);
			data.credentials = data.credentials.filter((c) => c.userId !== user.id);
			data.credentials.push({ userId: user.id, passwordHash, updatedAt: now });
			if (invitation.purpose === 'activate') user.status = 'active';
			// a new password signs the account out everywhere
			revokeSessions(data, user.id);
			audit(data, { actor: user, action: invitation.purpose === 'activate' ? 'account.activated' : 'password.reset.completed', target: user, ip });
			return { purpose: invitation.purpose };
		});
		if ('error' in outcome) return fail(400, { errors: {} as Record<string, string>, error: outcome.error });
		redirect(303, `/login?done=${outcome.purpose === 'activate' ? 'activated' : 'reset'}`);
	}
};
