import { error, fail, redirect } from '@sveltejs/kit';
import type { User } from '#lib/types';
import { db, mutate } from '#lib/server/store';
import { primaryCampaign } from '#lib/server/instance';
import { accountProblems, audit, ensureAuthTables, normEmail, normUsername, ownerExists, setupClaim, syncMembership } from '#lib/server/auth/accounts';
import { gmSetupEnabled } from '#lib/server/auth/config';
import { hashPassword, minLength, passwordProblem } from '#lib/server/auth/password';
import { limits, waitMessage } from '#lib/server/auth/rate-limit';
import { clientIp } from '#lib/server/auth/request';
import { newId } from '#lib/server/auth/tokens';
import { endSession, SESSION_COOKIE } from '#lib/server/auth/sessions';
import { completeSignIn } from '#lib/server/auth/signin';
import { ensureAvatar } from '#lib/server/avatars';
import { retireSetupCode, setupCodeMatches } from '#lib/server/auth/setup-code';

// Campaign Owner setup (the first account). Exists only while
// INITIAL_SETUP_ENABLED=true (or the older GM_SETUP_ENABLED/ADMIN_SETUP_ENABLED); otherwise
// both the page and its form answer 404, exactly like a page that doesn't
// exist. Even when enabled it closes for good once the Campaign Owner account
// exists (checked again inside the write, so two submissions can't both win).
// Creating the Owner also needs the one-time setup code printed in the server
// log (or INITIAL_SETUP_TOKEN), so only someone who runs the server can claim
// it (see #lib/server/auth/setup-code).
//
// A ledger from before accounts has a game master profile with no password;
// setup takes it over, so their memberships, bookmarks and drafts carry on.

const CLOSED = 'The Campaign Owner account already exists, so setup is closed. Sign in instead.';

function guard() {
	if (!gmSetupEnabled()) error(404, 'Not found');
}

export const load = ({ locals, url }) => {
	guard();
	const data = db();
	const claim = setupClaim(data);
	return {
		campaign: primaryCampaign(data)?.name ?? 'Campaign Ledger',
		closed: ownerExists(data),
		signedIn: !!locals.user,
		claimName: claim?.name ?? null,
		minLength: minLength(),
		code: url.searchParams.get('code') ?? ''
	};
};

export const actions = {
	default: async (event) => {
		guard();
		const ip = clientIp(event);
		const wait = limits.setup.hit(ip);
		const form = await event.request.formData();
		const code = String(form.get('code') ?? '');
		const values = { username: normUsername(form.get('username')), email: normEmail(form.get('email')), code };
		if (wait) return fail(429, { values, errors: {} as Record<string, string>, error: waitMessage(wait) });
		const data = db();
		if (ownerExists(data)) return fail(409, { values, errors: {} as Record<string, string>, error: CLOSED });
		if (!setupCodeMatches(code)) {
			const message = code.trim() ? "That setup code isn't right. Copy it from the server log again." : 'Enter the setup code from the server log.';
			return fail(403, { values: { ...values, code: '' }, errors: { code: message } as Record<string, string>, error: null });
		}

		const claim = setupClaim(data);
		const name = claim?.name ?? values.username;
		const errors = accountProblems(data, { username: values.username, email: values.email, name }, claim?.id);
		const password = String(form.get('password') ?? '');
		const p = passwordProblem(password, String(form.get('confirm') ?? ''), { username: values.username, email: values.email, name });
		if (p) errors[p.includes("don't match") ? 'confirm' : 'password'] = p;
		if (Object.keys(errors).length) return fail(400, { values, errors, error: null });

		const passwordHash = await hashPassword(password);
		const result = mutate((d) => {
			ensureAuthTables(d);
			if (ownerExists(d)) return 'closed' as const;
			const now = new Date().toISOString();
			const target = setupClaim(d);
			let user: User;
			if (target) {
				Object.assign(target, { handle: values.username, email: values.email, systemRole: 'campaign_owner', status: 'active' });
				user = ensureAvatar(target);
			} else {
				user = { id: newId('u'), name, handle: values.username, email: values.email, systemRole: 'campaign_owner', status: 'active', createdAt: now, lastLoginAt: null };
				d.users.push(ensureAvatar(user));
			}
			d.credentials = d.credentials.filter((c) => c.userId !== user.id);
			d.credentials.push({ userId: user.id, passwordHash, updatedAt: now });
			syncMembership(d, user, { worldOwner: true });
			audit(d, { actor: user, action: 'owner.setup', target: user, detail: target ? `took over the game master profile "${user.name}"` : 'Campaign Owner', ip });
			return user;
		});
		if (result === 'closed') return fail(409, { values, errors: {} as Record<string, string>, error: CLOSED });
		retireSetupCode();
		// signed straight in, then on to two-factor setup: the Campaign Owner
		// can open nothing else until it's done (see hooks.server.ts)
		endSession(event.cookies.get(SESSION_COOKIE));
		completeSignIn(event, result, 'password');
		redirect(303, '/account/two-factor');
	}
};
