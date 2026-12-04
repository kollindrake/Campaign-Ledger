import { error, fail, redirect } from '@sveltejs/kit';
import type { User } from '#lib/types';
import { db, mutate } from '#lib/server/store';
import { primaryCampaign } from '#lib/server/instance';
import { accountProblems, audit, ensureAuthTables, normEmail, normUsername, gameMasterExists, setupClaim, syncMembership } from '#lib/server/auth/accounts';
import { gmSetupEnabled } from '#lib/server/auth/config';
import { hashPassword, minLength, passwordProblem } from '#lib/server/auth/password';
import { limits, waitMessage } from '#lib/server/auth/rate-limit';
import { clientIp } from '#lib/server/auth/request';
import { newId } from '#lib/server/auth/tokens';
import { ensureAvatar } from '#lib/server/avatars';

// Game Master setup. Exists only while GM_SETUP_ENABLED=true (or the old
// ADMIN_SETUP_ENABLED); otherwise
// both the page and its form answer 404, exactly like a page that doesn't
// exist. Even when enabled it closes for good once a Game Master account
// exists (checked again inside the write, so two submissions can't both win).
//
// A ledger from before accounts has a game master profile with no password;
// setup takes it over, so their memberships, bookmarks and drafts carry on.

const CLOSED = 'A Game Master account already exists, so setup is closed. Sign in instead.';

function guard() {
	if (!gmSetupEnabled()) error(404, 'Not found');
}

export const load = ({ locals }) => {
	guard();
	const data = db();
	const claim = setupClaim(data);
	return {
		campaign: primaryCampaign(data)?.name ?? 'Campaign Ledger',
		closed: gameMasterExists(data),
		signedIn: !!locals.user,
		claimName: claim?.name ?? null,
		minLength: minLength()
	};
};

export const actions = {
	default: async (event) => {
		guard();
		const ip = clientIp(event);
		const wait = limits.setup.hit(ip);
		const form = await event.request.formData();
		const values = { username: normUsername(form.get('username')), email: normEmail(form.get('email')) };
		if (wait) return fail(429, { values, errors: {} as Record<string, string>, error: waitMessage(wait) });
		const data = db();
		if (gameMasterExists(data)) return fail(409, { values, errors: {} as Record<string, string>, error: CLOSED });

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
			if (gameMasterExists(d)) return 'closed' as const;
			const now = new Date().toISOString();
			const target = setupClaim(d);
			let user: User;
			if (target) {
				Object.assign(target, { handle: values.username, email: values.email, systemRole: 'game_master', status: 'active' });
				user = ensureAvatar(target);
			} else {
				user = { id: newId('u'), name, handle: values.username, email: values.email, systemRole: 'game_master', status: 'active', createdAt: now, lastLoginAt: null };
				d.users.push(ensureAvatar(user));
			}
			d.credentials = d.credentials.filter((c) => c.userId !== user.id);
			d.credentials.push({ userId: user.id, passwordHash, updatedAt: now });
			syncMembership(d, user, { worldOwner: true });
			audit(d, { actor: user, action: 'gm.setup', target: user, detail: target ? `took over the game master profile "${user.name}"` : 'first Game Master', ip });
			return 'ok' as const;
		});
		if (result === 'closed') return fail(409, { values, errors: {} as Record<string, string>, error: CLOSED });
		redirect(303, '/login?done=setup');
	}
};
