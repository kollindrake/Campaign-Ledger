import { error, fail, redirect } from '@sveltejs/kit';
import type { User } from '#lib/types';
import { db, mutate } from '#lib/server/store';
import { primaryCampaign } from '#lib/server/instance';
import { accountProblems, adminExists, audit, ensureAuthTables, normEmail, normUsername, setupClaim, syncMembership } from '#lib/server/auth/accounts';
import { adminSetupEnabled } from '#lib/server/auth/config';
import { hashPassword, passwordProblem } from '#lib/server/auth/password';
import { limits, waitMessage } from '#lib/server/auth/rate-limit';
import { clientIp } from '#lib/server/auth/request';
import { newId } from '#lib/server/auth/tokens';

// Administrator setup. Exists only while ADMIN_SETUP_ENABLED=true; otherwise
// both the page and its form answer 404, exactly like a page that doesn't
// exist. Even when enabled it closes for good once an administrator account
// exists (checked again inside the write, so two submissions can't both win).
//
// A ledger from before accounts has a game master profile with no password;
// setup takes it over, so their memberships, bookmarks and drafts carry on.

function guard() {
	if (!adminSetupEnabled()) error(404, 'Not found');
}

export const load = ({ locals }) => {
	guard();
	const data = db();
	const claim = setupClaim(data);
	return {
		campaign: primaryCampaign(data)?.name ?? 'Campaign Ledger',
		closed: adminExists(data),
		signedIn: !!locals.user,
		claimName: claim?.name ?? null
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
		if (adminExists(data)) return fail(409, { values, errors: {} as Record<string, string>, error: 'An administrator account already exists, so setup is closed. Sign in instead.' });

		const claim = setupClaim(data);
		const name = claim?.name ?? values.username;
		const errors = accountProblems(data, { username: values.username, email: values.email, name }, claim?.id);
		const password = String(form.get('password') ?? '');
		const p = passwordProblem(password, String(form.get('confirm') ?? ''), values.username);
		if (p) errors[p.includes("don't match") ? 'confirm' : 'password'] = p;
		if (Object.keys(errors).length) return fail(400, { values, errors, error: null });

		const passwordHash = await hashPassword(password);
		const result = mutate((d) => {
			ensureAuthTables(d);
			if (adminExists(d)) return 'closed' as const;
			const now = new Date().toISOString();
			const target = setupClaim(d);
			let user: User;
			if (target) {
				Object.assign(target, { handle: values.username, email: values.email, systemRole: 'admin', status: 'active' });
				user = target;
			} else {
				user = { id: newId('u'), name, handle: values.username, email: values.email, systemRole: 'admin', status: 'active', createdAt: now, lastLoginAt: null };
				d.users.push(user);
			}
			d.credentials = d.credentials.filter((c) => c.userId !== user.id);
			d.credentials.push({ userId: user.id, passwordHash, updatedAt: now });
			syncMembership(d, user, { worldOwner: true });
			audit(d, { actor: user, action: 'admin.setup', target: user, detail: target ? `took over the game master profile "${user.name}"` : 'first administrator', ip });
			return 'ok' as const;
		});
		if (result === 'closed') return fail(409, { values, errors: {} as Record<string, string>, error: 'An administrator account already exists, so setup is closed. Sign in instead.' });
		redirect(303, '/login?done=setup');
	}
};
