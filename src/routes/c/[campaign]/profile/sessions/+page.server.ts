import { fail } from '@sveltejs/kit';
import type { RequestEvent } from '@sveltejs/kit';
import { campaignContext } from '#lib/server/context';
import { db, mutate } from '#lib/server/store';
import { audit } from '#lib/server/auth/accounts';
import { securityPolicy } from '#lib/server/auth/policy';
import { clientIp } from '#lib/server/auth/request';
import { deviceLabel, revokeSessions, sessionRef, sessionsOf } from '#lib/server/auth/sessions';

// Your account → Sessions: every browser signed in to your account, with
// sign-out for one or all of the others. Sessions are named by a reference
// derived from their id, never the id (the hash of the cookie) itself.

export const load = ({ params, locals }) => {
	campaignContext(params.campaign, locals.viewer);
	const data = db();
	const p = securityPolicy(data);
	return { sessions: sessionsOf(data, locals.user!.id, locals.sessionId), policy: { idleHours: p.sessionIdleHours, days: p.sessionDays } };
};

function begin(event: RequestEvent) {
	campaignContext(event.params.campaign!, event.locals.viewer);
	return { me: event.locals.user!, ip: clientIp(event), current: event.locals.sessionId };
}

export const actions = {
	revoke: async (event) => {
		const { me, ip, current } = begin(event);
		const ref = String((await event.request.formData()).get('ref') ?? '');
		const res = mutate((d) => {
			const s = d.sessions.find((x) => x.userId === me.id && sessionRef(x.id) === ref);
			if (!s) return { error: 'That session has already ended.' };
			if (s.id === current) return { error: 'To end this session, sign out.' };
			d.sessions = d.sessions.filter((x) => x !== s);
			audit(d, { actor: me, action: 'session.revoked', target: me, detail: `${deviceLabel(s.userAgent)}${s.ip ? `, ${s.ip}` : ''}`, ip });
			return { saved: `Signed out ${deviceLabel(s.userAgent)}.` };
		});
		if ('error' in res) return fail(400, { error: res.error });
		return res;
	},
	others: async (event) => {
		const { me, ip, current } = begin(event);
		const n = mutate((d) => {
			const ended = revokeSessions(d, me.id, current);
			if (ended) audit(d, { actor: me, action: 'session.revoked-others', target: me, detail: `${ended} session${ended === 1 ? '' : 's'}`, ip });
			return ended;
		});
		return { saved: n ? `Signed out ${n} other session${n === 1 ? '' : 's'}.` : 'There were no other sessions.' };
	}
};
