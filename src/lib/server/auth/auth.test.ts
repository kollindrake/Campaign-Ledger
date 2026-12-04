import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { LedgerData, User } from '#lib/types';
import { createBlank } from '../instance';
import { createSeed } from '../seed';
import { migrate, CURRENT_VERSION } from '../migrations';
import * as store from '../store';
import { validateLedger } from '../db/validate';
import { testDb } from '../db/pglite.test-helper';
import { compareLedgers, importLedger } from '../db/import';
import { applyChanges, diff, loadLedger } from '../db/ledger';
import { roleIn } from '../access';
import { accountProblems, activeAdmins, adminExists, removeAccount, setupClaim, syncMembership, wouldRemoveLastAdmin } from './accounts';
import { accountsUpgrade } from './upgrade';
import { adminSetupEnabled, expiryChoices, inviteExpiryHours } from './config';
import { issueInvitation, lookupInvitation, openInvitation, revokeInvitations } from './invitations';
import { hashPassword, needsRehash, passwordProblem, verifyPassword } from './password';
import { can } from './permissions';
import { RateLimiter } from './rate-limit';
import { safeNext } from './request';
import { endSession, resolveSession, revokeSessions, startSession } from './sessions';
import { hashToken } from './tokens';

let data: LedgerData;
const meta = { ip: '127.0.0.1', userAgent: 'test' };

/** A blank install after administrator setup, plus one invited player. */
function installed(): { data: LedgerData; admin: User; player: User } {
	const d = createBlank({ campaignName: 'Salt & Iron' });
	const admin: User = { id: 'u-a', name: 'Ada', handle: 'ada', email: 'ada@example.test', systemRole: 'admin', status: 'active', createdAt: '2026-12-01T00:00:00Z' };
	const player: User = { id: 'u-p', name: 'Pip', handle: 'pip', email: 'pip@example.test', systemRole: 'player', status: 'pending', createdAt: '2026-12-01T00:00:00Z' };
	d.users.push(admin, player);
	d.credentials.push({ userId: admin.id, passwordHash: 'x', updatedAt: '2026-12-01T00:00:00Z' });
	syncMembership(d, admin, { worldOwner: true });
	syncMembership(d, player);
	return { data: d, admin, player };
}

beforeEach(() => {
	data = installed().data;
	store.__setData(data);
});
afterEach(() => store.__setData(null));

describe('passwords', () => {
	it('hashes with Argon2id and verifies', async () => {
		const h = await hashPassword('correct horse battery');
		expect(h).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
		expect(await verifyPassword('correct horse battery', h)).toBe(true);
		expect(await verifyPassword('wrong horse battery', h)).toBe(false);
		expect(await verifyPassword('anything', 'not-a-hash')).toBe(false);
		expect(needsRehash(h)).toBe(false);
		expect(needsRehash('$argon2id$v=19$m=4096,t=1,p=1$aaaa$bbbb')).toBe(true);
	});
	it('checks length, confirmation and username reuse', () => {
		expect(passwordProblem('short', 'short')).toMatch(/at least 12/);
		expect(passwordProblem('long enough pass', 'long enough pasS')).toMatch(/don't match/);
		expect(passwordProblem('pippippippip', 'pippippippip', 'pippippippip')).toMatch(/username/);
		expect(passwordProblem('long enough pass', 'long enough pass', 'pip')).toBeNull();
	});
});

describe('configuration', () => {
	it('administrator setup is off unless ADMIN_SETUP_ENABLED is true', () => {
		expect(adminSetupEnabled({})).toBe(false);
		expect(adminSetupEnabled({ ADMIN_SETUP_ENABLED: 'false' })).toBe(false);
		expect(adminSetupEnabled({ ADMIN_SETUP_ENABLED: 'true' })).toBe(true);
		expect(adminSetupEnabled({ ADMIN_SETUP_ENABLED: 'TRUE' })).toBe(true);
	});
	it('invitation lifetime is configurable and always offered', () => {
		expect(inviteExpiryHours({})).toBe(72);
		expect(inviteExpiryHours({ INVITE_EXPIRY_HOURS: '12' })).toBe(12);
		expect(inviteExpiryHours({ INVITE_EXPIRY_HOURS: 'nonsense' })).toBe(72);
		expect(expiryChoices({ INVITE_EXPIRY_HOURS: '12' }).map((c) => c.hours)).toContain(12);
	});
});

describe('accounts', () => {
	it('blank installs have no accounts, so no default credentials', () => {
		const d = createBlank();
		expect(d.users).toEqual([]);
		expect(d.credentials).toEqual([]);
		expect(adminExists(d)).toBe(false);
	});
	it('validates usernames and emails, case-insensitively unique', () => {
		expect(accountProblems(data, { username: 'ada', name: 'A', email: 'new@example.test' })).toHaveProperty('username');
		expect(accountProblems(data, { username: 'new', name: 'A', email: 'ADA@example.test'.toLowerCase() })).toHaveProperty('email');
		expect(accountProblems(data, { username: 'x', name: 'A', email: 'nope' })).toMatchObject({ username: expect.any(String), email: expect.any(String) });
		expect(accountProblems(data, { username: 'ada', name: 'Ada', email: 'ada@example.test' }, 'u-a')).toEqual({});
	});
	it('administrators are GMs of the campaign; players are players', () => {
		const c = data.campaigns[0];
		expect(roleIn(c, data.users.find((u) => u.id === 'u-a')!)).toBe('gm');
		expect(roleIn(c, data.users.find((u) => u.id === 'u-p')!)).toBe('player');
	});
	it('capabilities follow the system role and need an active account', () => {
		const [admin, player] = data.users;
		expect(can(admin, 'users.manage')).toBe(true);
		expect(can(player, 'users.manage')).toBe(false);
		expect(can({ ...admin, status: 'disabled' }, 'users.manage')).toBe(false);
		expect(can(null, 'users.manage')).toBe(false);
	});
	it('never leaves the installation without an active administrator', () => {
		expect(activeAdmins(data).map((u) => u.id)).toEqual(['u-a']);
		expect(wouldRemoveLastAdmin(data, 'u-a')).toBe(true);
		expect(wouldRemoveLastAdmin(data, 'u-p')).toBe(false);
		data.users.push({ id: 'u-b', name: 'Bea', handle: 'bea', systemRole: 'admin', status: 'active' });
		expect(wouldRemoveLastAdmin(data, 'u-a')).toBe(false);
	});
	it('deleting an account removes its memberships, sign-ins and links, and the ledger stays valid', () => {
		const p = data.users.find((u) => u.id === 'u-p')!;
		issueInvitation(data, p, { purpose: 'activate', actor: null });
		removeAccount(data, 'u-p');
		expect(data.users.some((u) => u.id === 'u-p')).toBe(false);
		expect(data.campaigns[0].members.some((m) => m.userId === 'u-p')).toBe(false);
		expect(data.invitations).toEqual([]);
		expect(validateLedger(data)).toEqual([]);
	});
	it('demoting to player drops an explicit world GM role', () => {
		const a = data.users.find((u) => u.id === 'u-a')!;
		a.systemRole = 'player';
		syncMembership(data, a);
		expect(data.campaigns[0].members.find((m) => m.userId === 'u-a')?.role).toBe('player');
		expect(data.worlds[0].members.some((m) => m.userId === 'u-a')).toBe(false);
	});
});

describe('data version 10', () => {
	it('turns existing users into pending accounts without passwords: GMs become administrators', () => {
		// the demo ledger as a version 9 file: plain users, no account tables
		const { credentials: _c, invitations: _i, sessions: _s, auditLog: _a, ...rest } = structuredClone(createSeed());
		const v9 = { ...rest, version: 9, users: rest.users.map((u) => ({ id: u.id, name: u.name, handle: u.handle })) };
		const up = migrate(v9 as never)!.data;
		expect(up.version).toBe(CURRENT_VERSION);
		expect(up.users.every((u) => u.status === 'pending' && u.email === null)).toBe(true);
		expect(up.users.find((u) => u.id === 'u-ines')?.systemRole).toBe('admin');
		expect(up.users.find((u) => u.id === 'u-mira')?.systemRole).toBe('player');
		expect(up.credentials).toEqual([]);
		expect(up.sessions).toEqual([]);
		expect(adminExists(up)).toBe(false);
	});
	it('makes usernames lowercase and unique without touching ids', () => {
		const out = accountsUpgrade({ version: 9, users: [{ id: 'a', name: 'A', handle: 'Sam' }, { id: 'b', name: 'B', handle: 'sam' }, { id: 'c', name: 'C', handle: '' }], campaigns: [], worlds: [] }) as unknown as LedgerData;
		expect(out.users.map((u) => [u.id, u.handle])).toEqual([
			['a', 'sam'],
			['b', 'sam-2'],
			['c', 'user']
		]);
	});
	it('setup takes over the carried-over GM profile', () => {
		const up = accountsUpgrade(createSeed() as never) as unknown as LedgerData;
		for (const u of up.users) Object.assign(u, { status: 'pending' });
		up.credentials = [];
		const claim = setupClaim(up);
		expect(claim?.systemRole).toBe('admin');
		expect(up.campaigns[0].members.find((m) => m.userId === claim!.id)?.role).toBe('gm');
	});
});

describe('invitations', () => {
	it('are random, stored only as a hash, single-use and expire', () => {
		const p = data.users.find((u) => u.id === 'u-p')!;
		const now = Date.parse('2026-12-04T00:00:00Z');
		const { token, invitation } = issueInvitation(data, p, { purpose: 'activate', hours: 24, actor: null }, now);
		expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
		expect(invitation.tokenHash).toBe(hashToken(token));
		expect(JSON.stringify(data)).not.toContain(token);
		expect(lookupInvitation(token, now, data)).toMatchObject({ ok: true, user: { id: 'u-p' } });
		expect(lookupInvitation(token, now + 25 * 3_600_000, data)).toEqual({ ok: false, reason: 'expired' });
		expect(lookupInvitation(token.slice(0, -1) + (token.endsWith('A') ? 'B' : 'A'), now, data)).toEqual({ ok: false, reason: 'invalid' });
		expect(lookupInvitation('../etc', now, data)).toEqual({ ok: false, reason: 'invalid' });
		invitation.usedAt = new Date(now).toISOString();
		expect(lookupInvitation(token, now, data)).toEqual({ ok: false, reason: 'used' });
	});
	it('regenerating revokes the old link; revoking closes it', () => {
		const p = data.users.find((u) => u.id === 'u-p')!;
		const first = issueInvitation(data, p, { purpose: 'activate', actor: null });
		const second = issueInvitation(data, p, { purpose: 'activate', actor: null });
		expect(lookupInvitation(first.token, Date.now(), data)).toEqual({ ok: false, reason: 'revoked' });
		expect(lookupInvitation(second.token, Date.now(), data).ok).toBe(true);
		expect(openInvitation(data, p.id)?.id).toBe(second.invitation.id);
		expect(revokeInvitations(data, p.id)).toBe(1);
		expect(lookupInvitation(second.token, Date.now(), data)).toEqual({ ok: false, reason: 'revoked' });
	});
	it("don't work for disabled accounts, and activation links don't work once active", () => {
		const p = data.users.find((u) => u.id === 'u-p')!;
		const { token } = issueInvitation(data, p, { purpose: 'activate', actor: null });
		p.status = 'disabled';
		expect(lookupInvitation(token, Date.now(), data)).toEqual({ ok: false, reason: 'disabled' });
		p.status = 'active';
		expect(lookupInvitation(token, Date.now(), data)).toEqual({ ok: false, reason: 'used' });
	});
});

describe('sessions', () => {
	it('sign in, stay signed in, sign out; only the hash is stored', () => {
		const a = data.users.find((u) => u.id === 'u-a')!;
		const { token } = startSession(a, meta);
		expect(data.sessions).toHaveLength(1);
		expect(data.sessions[0].id).toBe(hashToken(token));
		expect(JSON.stringify(data)).not.toContain(token);
		expect(a.lastLoginAt).toBeTruthy();
		expect(resolveSession(token)?.user.id).toBe('u-a');
		expect(resolveSession('nope')).toBeNull();
		endSession(token);
		expect(resolveSession(token)).toBeNull();
	});
	it('a disabled account is signed out at once, and revoking ends every session', () => {
		const a = data.users.find((u) => u.id === 'u-a')!;
		const one = startSession(a, meta);
		const two = startSession(a, meta);
		a.status = 'disabled';
		expect(resolveSession(one.token)).toBeNull();
		a.status = 'active';
		expect(resolveSession(two.token)?.user.id).toBe('u-a');
		expect(revokeSessions(data, a.id)).toBe(2);
		expect(resolveSession(two.token)).toBeNull();
	});
	it('expired sessions are refused', () => {
		const a = data.users.find((u) => u.id === 'u-a')!;
		const { token } = startSession(a, meta, Date.parse('2026-01-01T00:00:00Z'));
		expect(resolveSession(token, Date.parse('2026-06-01T00:00:00Z'))).toBeNull();
	});
});

describe('request helpers', () => {
	it('rate limits per key in fixed windows', () => {
		const r = new RateLimiter(2, 1000);
		expect(r.hit('k', 0)).toBe(0);
		expect(r.hit('k', 1)).toBe(0);
		expect(r.hit('k', 2)).toBeGreaterThan(0);
		expect(r.hit('other', 2)).toBe(0);
		expect(r.hit('k', 1001)).toBe(0);
	});
	it('only follows same-site paths after sign-in', () => {
		expect(safeNext('/c/salt-iron/e/1')).toBe('/c/salt-iron/e/1');
		expect(safeNext('//evil.example')).toBe('/');
		expect(safeNext('https://evil.example')).toBe('/');
		expect(safeNext('/\\evil.example')).toBe('/');
		expect(safeNext('/login')).toBe('/');
	});
});

describe('PostgreSQL', () => {
	it('stores accounts, credentials, links, sessions and the audit log in their own tables and reads them back', async () => {
		const { db, close } = await testDb();
		try {
			const { data: d, player } = installed();
			issueInvitation(d, player, { purpose: 'activate', actor: null });
			d.sessions.push({ id: hashToken('t'), userId: 'u-a', createdAt: '2026-12-01T00:00:00Z', expiresAt: '2026-12-15T00:00:00Z', lastSeenAt: '2026-12-01T00:00:00Z', ip: null, userAgent: null });
			d.auditLog.push({ id: 'a-1', at: '2026-12-01T00:00:00Z', actorId: 'u-a', action: 'account.created', targetId: 'u-p', detail: '', ip: null });
			expect(validateLedger(d)).toEqual([]);
			const r = await importLedger(db, JSON.stringify(d));
			expect(r.error).toBeNull();
			const back = (await loadLedger(db))!;
			expect(compareLedgers(d, back.data)).toEqual([]);
			const users = await db.selectFrom('users' as never).selectAll().execute();
			expect(users.find((u: Record<string, unknown>) => u.id === 'u-a')).toMatchObject({ status: 'active', system_role: 'admin', email: 'ada@example.test' });
			// password hashes are not part of the user's own document
			expect(JSON.stringify(users)).not.toContain('passwordHash');
			// deleting an account deletes its rows in one change set
			const next = structuredClone(back.data);
			removeAccount(next, 'u-p');
			await db.transaction().execute((trx) => applyChanges(trx, diff(next, back.snapshot)));
			expect((await loadLedger(db))!.data.invitations).toEqual([]);
		} finally {
			await close();
		}
	});
});
