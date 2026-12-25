import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { LedgerData, User } from '#lib/types';
import { createBlank } from '../instance';
import { createSeed } from '../seed';
import { migrate, CURRENT_VERSION } from '../migrations';
import * as store from '../store';
import { validateLedger } from '../db/validate';
import { testDb } from '../db/pglite.test-helper';
import { compareLedgers, importLedger, upgradeStoredData } from '../db/import';
import { applyChanges, diff, loadLedger, setDataVersion } from '../db/ledger';
import { migrateSchema } from '../db/connect';
import { TABLES } from '../db/tables';
import { sql } from 'kysely';
import { canEnter, may } from '../access';
import { accountProblems, audit, ownerExists, ownerOf, protectedAccount, removeAccount, setupClaim, syncMembership } from './accounts';
import { accountsUpgrade, gmRolesUpgrade } from './upgrade';
import { gmSetupEnabled, usesLegacySetupVar, expiryChoices, inviteExpiryHours } from './config';
import { issueInvitation, lookupInvitation, openInvitation, revokeInvitations } from './invitations';
import { hashPassword, needsRehash, passwordProblem, verifyPassword } from './password';
import { actorLabel, can, canManageSecurity } from './permissions';
import { accountType, outranks } from './roles';
import { AGM_ROLE_ID, GM_ROLE_ID } from './roles-upgrade';
import { RateLimiter } from './rate-limit';
import { safeNext } from './request';
import { endSession, resolveSession, revokeSessions, startSession } from './sessions';
import { hashToken } from './tokens';

let data: LedgerData;
const meta = { ip: '127.0.0.1', userAgent: 'test' };

/** A blank install after administrator setup, plus one invited player. */
function installed(): { data: LedgerData; admin: User; player: User } {
	const d = createBlank({ campaignName: 'Salt & Iron' });
	const admin: User = { id: 'u-a', name: 'Ada', handle: 'ada', email: 'ada@example.test', accountType: 'standard_user', roleIds: [GM_ROLE_ID], status: 'active', createdAt: '2026-12-01T00:00:00Z' };
	const player: User = { id: 'u-p', name: 'Pip', handle: 'pip', email: 'pip@example.test', accountType: 'standard_user', status: 'pending', createdAt: '2026-12-01T00:00:00Z' };
	d.users.push(admin, player);
	d.credentials.push({ userId: admin.id, passwordHash: 'x', updatedAt: '2026-12-01T00:00:00Z' });
	syncMembership(d, admin);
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
		expect(passwordProblem('short', 'short')).toMatch(/at least 8/);
		expect(passwordProblem('long enough pass', 'long enough pasS')).toMatch(/don't match/);
		expect(passwordProblem('pipthemouse', 'pipthemouse', 'pipthemouse')).toMatch(/username/);
		expect(passwordProblem('long enough pass', 'long enough pass', 'pip')).toBeNull();
	});
});

describe('configuration', () => {
	it('Game Master setup is off unless GM_SETUP_ENABLED is true', () => {
		expect(gmSetupEnabled({})).toBe(false);
		expect(gmSetupEnabled({ GM_SETUP_ENABLED: 'false' })).toBe(false);
		expect(gmSetupEnabled({ GM_SETUP_ENABLED: 'true' })).toBe(true);
		expect(gmSetupEnabled({ GM_SETUP_ENABLED: 'TRUE' })).toBe(true);
	});
	it('still honours the old ADMIN_SETUP_ENABLED name, but GM_SETUP_ENABLED wins', () => {
		expect(gmSetupEnabled({ ADMIN_SETUP_ENABLED: 'true' })).toBe(true);
		expect(usesLegacySetupVar({ ADMIN_SETUP_ENABLED: 'true' })).toBe(true);
		expect(gmSetupEnabled({ ADMIN_SETUP_ENABLED: 'true', GM_SETUP_ENABLED: 'false' })).toBe(false);
		expect(usesLegacySetupVar({ GM_SETUP_ENABLED: 'true' })).toBe(false);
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
		expect(ownerExists(d)).toBe(false);
	});
	it('validates usernames and emails, case-insensitively unique', () => {
		expect(accountProblems(data, { username: 'ada', name: 'A', email: 'new@example.test' })).toHaveProperty('username');
		expect(accountProblems(data, { username: 'new', name: 'A', email: 'ADA@example.test'.toLowerCase() })).toHaveProperty('email');
		expect(accountProblems(data, { username: 'x', name: 'A', email: 'nope' })).toMatchObject({ username: expect.any(String), email: expect.any(String) });
		expect(accountProblems(data, { username: 'ada', name: 'Ada', email: 'ada@example.test' }, 'u-a')).toEqual({});
	});
	it('every account is a member; what it may do comes from its type and roles', () => {
		const c = data.campaigns[0];
		const [admin, player] = data.users;
		expect([admin, player].every((u) => canEnter(c, u))).toBe(true);
		expect(may(admin, c, 'view_hidden')).toBe(true);
		expect(may(player, c, 'view_hidden')).toBe(false);
		expect(may(player, c, 'view_directory')).toBe(true);
	});
	it('permissions need an active account', () => {
		const [admin, player] = data.users;
		expect(can(admin, 'manage_accounts')).toBe(true);
		expect(can(player, 'manage_accounts')).toBe(false);
		expect(can({ ...admin, status: 'disabled' }, 'manage_accounts')).toBe(false);
		expect(can(null, 'manage_accounts')).toBe(false);
	});
	it('protects the Master User, the one account that always keeps control', () => {
		const a = data.users.find((u) => u.id === 'u-a')!;
		expect(protectedAccount(a)).toBeNull();
		a.accountType = 'master_user';
		expect(ownerOf(data)?.id).toBe('u-a');
		expect(protectedAccount(a)).toMatch(/Master User/);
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
});

describe('data version 10', () => {
	it('turns existing users into pending accounts without passwords: GMs become administrators', () => {
		// the demo ledger as a version 9 file: plain users, no account tables
		const { credentials: _c, invitations: _i, sessions: _s, auditLog: _a, ...rest } = structuredClone(createSeed());
		const v9 = { ...rest, version: 9, users: rest.users.map((u: User) => ({ id: u.id, name: u.name, handle: u.handle })) };
		const up = migrate(v9 as never)!.data;
		expect(up.version).toBe(CURRENT_VERSION);
		expect(up.users.every((u) => u.status === 'pending' && u.email === null)).toBe(true);
		// then version 19 turned those into account types and roles
		expect(up.users.find((u) => u.id === 'u-ines')).toMatchObject({ accountType: 'standard_user', roleIds: [GM_ROLE_ID] });
		expect(up.users.find((u) => u.id === 'u-mira')).toMatchObject({ accountType: 'standard_user', roleIds: [] });
		expect(up.credentials).toEqual([]);
		expect(up.sessions).toEqual([]);
		expect(ownerExists(up)).toBe(false);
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
		const { credentials: _c, invitations: _i, sessions: _s, auditLog: _a, ...rest } = structuredClone(createSeed());
		const up = migrate({ ...rest, version: 9, users: rest.users.map((u: User) => ({ id: u.id, name: u.name, handle: u.handle })) } as never)!.data;
		expect(setupClaim(up)?.id).toBe('u-ines');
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
			expect(users.find((u: Record<string, unknown>) => u.id === 'u-a')).toMatchObject({ status: 'active', account_type: 'standard_user', email: 'ada@example.test' });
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

describe('Game Master roles (data version 11)', () => {
	/** The ledger as version 10 stored it: 'admin' roles, audit entries without snapshots. */
	function v10() {
		const { data: d, admin, player } = installed();
		const raw = structuredClone(d) as unknown as Record<string, unknown> & { version: number; users: Record<string, unknown>[] };
		raw.version = 10;
		for (const u of raw.users) Object.assign(u, { systemRole: u.id === admin.id ? 'admin' : 'player', accountType: undefined, roleIds: undefined });
		(raw.campaigns as { members: { userId: string; role: string }[] }[])[0].members.find((m) => m.userId === admin.id)!.role = 'gm';
		raw.auditLog = [
			{ id: 'a-1', at: '2026-12-01T00:00:00Z', actorId: admin.id, action: 'admin.setup', targetId: admin.id, detail: 'first administrator', ip: null },
			{ id: 'a-2', at: '2026-12-01T00:01:00Z', actorId: admin.id, action: 'account.created', targetId: 'u-gone', detail: '', ip: null }
		];
		raw.invitations = [{ id: 'inv-1', userId: player.id, purpose: 'activate', tokenHash: hashToken('t'), createdAt: '2026-12-01T00:00:00Z', createdBy: admin.id, expiresAt: '2099-01-01T00:00:00Z', usedAt: null, revokedAt: null }];
		return raw;
	}
	it('turns the Administrator who ran setup into the Master User and keeps passwords, invitations and history', () => {
		const before = v10();
		const up = migrate(before as never)!.data;
		expect(up.version).toBe(CURRENT_VERSION);
		// v11 made it a Game Master; v15 made the one who ran setup the Campaign Owner, v19 calls that the Master User
		expect(up.users.find((u) => u.id === 'u-a')).toMatchObject({ accountType: 'master_user', roleIds: [] });
		expect(up.users.find((u) => u.id === 'u-p')).toMatchObject({ accountType: 'standard_user', roleIds: [] });
		expect(up.credentials).toEqual(before.credentials);
		expect(up.invitations).toEqual(before.invitations);
		expect(up.auditLog.slice(2).map((a) => a.action)).toEqual(['account.type-migrated', 'account.type-migrated']);
		expect(up.auditLog[0]).toMatchObject({ action: 'owner.setup', detail: 'first Game Master', actorName: 'Ada', actorRole: 'game_master', targetName: 'Ada' });
		// history about a deleted account is kept
		expect(up.auditLog[1]).toMatchObject({ targetId: 'u-gone', targetName: 'Deleted account' });
		expect(validateLedger(up)).toEqual([]);
		expect(ownerExists(up)).toBe(true);
	});
	it('names the old roles on the way through', () => {
		expect(gmRolesUpgrade({ version: 10, users: [], auditLog: [] }).version).toBe(11);
	});
	it('the starting Assistant Game Master role manages content but not configuration or accounts', () => {
		const agm: User = { id: 'u-g', name: 'Gil', handle: 'gil', accountType: 'standard_user', roleIds: [AGM_ROLE_ID], status: 'active' };
		expect(can(agm, 'edit_entries')).toBe(true);
		for (const p of ['manage_campaign', 'manage_accounts', 'manage_roles', 'view_audit_log', 'administrator'] as const) expect(can(agm, p), p).toBe(false);
		expect(accountType(data, agm)).toBe('standard_user');
	});
	it('accounts manage only those ranked below them, and security settings are the Master User’s', () => {
		const make = (id: string, over: Partial<User>): User => ({ id, name: id, handle: id, accountType: 'standard_user', status: 'active', ...over });
		const master = make('m', { accountType: 'master_user' });
		const gm = make('g', { roleIds: [GM_ROLE_ID] });
		const gm2 = make('g2', { roleIds: [GM_ROLE_ID] });
		const agm = make('a', { roleIds: [AGM_ROLE_ID] });
		expect(outranks(data, master, gm)).toBe(true);
		expect(outranks(data, gm, master)).toBe(false);
		expect(outranks(data, gm, gm2)).toBe(false);
		expect(outranks(data, gm, agm)).toBe(true);
		expect(outranks(data, gm, gm)).toBe(false);
		expect(canManageSecurity(master)).toBe(true);
		expect(canManageSecurity(gm)).toBe(false);
		expect(canManageSecurity(make('o', { accountType: 'operator_user' }))).toBe(false);
	});
});

describe('audit attribution', () => {
	it('records "Display Name (Account Type)" as it was, even after a type change or deletion', () => {
		const gm = data.users.find((u) => u.id === 'u-a')!;
		const pip = data.users.find((u) => u.id === 'u-p')!;
		audit(data, { actor: gm, action: 'account.created', target: pip });
		audit(data, { actor: pip, action: 'account.activated', target: pip });
		pip.accountType = 'operator_user';
		pip.name = 'Pip Renamed';
		removeAccount(data, 'u-p');
		const [created, redeemed] = data.auditLog;
		expect(actorLabel(created.actorName, created.actorRole)).toBe('Ada (Standard User)');
		expect(created.targetName).toBe('Pip');
		expect(actorLabel(redeemed.actorName, redeemed.actorRole)).toBe('Pip (Standard User)');
		expect(data.auditLog).toHaveLength(2);
		// entries from before the rename keep the label they were written with
		expect(actorLabel('Ada', 'game_master')).toBe('Ada (Game Master)');
		expect(actorLabel('Ada', 'campaign_owner')).toBe('Ada (Campaign Owner)');
	});
	it('falls back to the username, and system actions have no actor', () => {
		const nameless: User = { id: 'u-n', name: '', handle: 'nameless', accountType: 'standard_user', status: 'active' };
		audit(data, { actor: nameless, action: 'account.activated', target: nameless });
		audit(data, { actor: null, action: 'maintenance' });
		expect(data.auditLog[0]).toMatchObject({ actorName: 'nameless', actorRole: 'standard_user' });
		expect(data.auditLog[1]).toMatchObject({ actorId: null, actorName: null, actorRole: null });
	});
});

describe('PostgreSQL upgrade to Game Master roles', () => {
	it('schemas 0005 to 0010 and the data upgrades turn a stored Administrator into the Master User', async () => {
		const { db, close } = await testDb({ upTo: '0004_accounts' });
		try {
			const { data: d } = installed();
			const v10 = structuredClone(d) as LedgerData;
			for (const u of v10.users) Object.assign(u, { systemRole: u.id === 'u-a' ? 'admin' : 'player', accountType: undefined, roleIds: undefined });
			v10.campaigns[0].members.find((m) => m.userId === 'u-a')!.role = 'gm';
			delete (v10 as Partial<LedgerData>).roles;
			v10.auditLog = [{ id: 'a-1', at: '2026-12-01T00:00:00Z', actorId: 'u-a', action: 'admin.setup', targetId: 'u-a', detail: 'first administrator', ip: null }];
			v10.version = 10;
			// write it the way schema 0004 stored it (no actor_role column yet)
			const cols = await sql<{ table_name: string; column_name: string }>`select table_name, column_name from information_schema.columns where table_schema = 'public'`.execute(db);
			const have = new Map<string, Set<string>>();
			for (const r of cols.rows) (have.get(r.table_name) ?? have.set(r.table_name, new Set()).get(r.table_name)!).add(r.column_name);
			await db.transaction().execute(async (trx) => {
				await sql`set constraints all deferred`.execute(trx);
				for (const spec of TABLES) {
					const columns = have.get(spec.table);
					if (!columns) continue; // added by a later schema migration
					const rows = spec.rows(v10).map((r) => {
						const old = Object.fromEntries(Object.entries(r).filter(([k]) => columns.has(k)).map(([k, v]) => [k, k === 'doc' ? JSON.stringify(v) : v]));
						if (spec.table === 'users') old.system_role = r.id === 'u-a' ? 'admin' : 'player';
						if (spec.table === 'directories') old.visibility = 'members';
						return old;
					});
					if (rows.length) await trx.insertInto(spec.table as never).values(rows as never).execute();
				}
				await setDataVersion(trx, 10);
			});
			expect(await migrateSchema(db)).toEqual(['0005_gm_roles', '0006_maps', '0007_account_security', '0008_campaign_owner', '0009_data_import', '0010_accounts_and_roles']);
			expect(await upgradeStoredData(db)).toBe(10);
			const back = (await loadLedger(db))!.data;
			// Game Master at version 11, then the Campaign Owner at version 15 (it ran setup), and the Master User at 19
			expect(back.users.find((u) => u.id === 'u-a')).toMatchObject({ accountType: 'master_user', status: 'active' });
			expect(back.credentials).toEqual(v10.credentials);
			expect(back.auditLog[0]).toMatchObject({ action: 'owner.setup', actorRole: 'game_master', actorName: 'Ada' });
			const row = await sql<{ account_type: string }>`select account_type from users where id = 'u-a'`.execute(db);
			expect(row.rows[0].account_type).toBe('master_user');
			const a = await sql<{ actor_role: string }>`select actor_role from audit_log where id = 'a-1'`.execute(db);
			expect(a.rows[0].actor_role).toBe('game_master');
		} finally {
			await close();
		}
	});
});
