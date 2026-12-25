import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { TOTP, Secret } from 'otpauth';
import type { LedgerData, User } from '#lib/types';
import { createBlank } from '../instance';
import { migrate, CURRENT_VERSION } from '../migrations';
import * as store from '../store';
import { validateLedger } from '../db/validate';
import { testDb } from '../db/pglite.test-helper';
import { applyChanges, diff, loadLedger, setDataVersion } from '../db/ledger';
import { audit, removeAccount, syncMembership } from './accounts';
import { confirmEnrollment, hashCode, mfaEnabled, mfaOf, regenerateRecoveryCodes, removeMfa, startEnrollment, verifyMfa } from './mfa';
import { passwordProblem } from './password';
import { defaultPolicy, mfaRequiredFor, mfaRequirementOf, saveSecuritySettings, securityPolicy } from './policy';
import { open, resetKeyCache, seal } from './secret-box';
import { resolveSession, revokeSessions, sessionRef, sessionsOf, startSession } from './sessions';
import { accountKey, clearFailures, countFailure, ipKey, lockLeft, recordFailure, resetUnknown, RULES, throttleWait, unknownFailure, unknownWait } from './throttle';
import { GM_ROLE_ID } from './roles-upgrade';
import { ownerUpgrade, securityUpgrade } from './upgrade';

let data: LedgerData;
let gm: User;
let player: User;
let keyDir: string;

beforeEach(() => {
	keyDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ledger-key-'));
	process.env.LEDGER_KEY_FILE = path.join(keyDir, 'secret.key');
	delete process.env.LEDGER_SECRET_KEY;
	resetKeyCache();
	resetUnknown();
	data = createBlank({ campaignName: 'Salt & Iron' });
	gm = { id: 'u-g', name: 'Ada Lovelace', handle: 'ada', email: 'ada@example.test', accountType: 'standard_user', roleIds: [GM_ROLE_ID], status: 'active' };
	player = { id: 'u-p', name: 'Pip', handle: 'pip', email: 'pip@example.test', accountType: 'standard_user', status: 'active' };
	data.users.push(gm, player);
	data.credentials.push({ userId: gm.id, passwordHash: 'x', updatedAt: '2026-12-01T00:00:00Z' }, { userId: player.id, passwordHash: 'x', updatedAt: '2026-12-01T00:00:00Z' });
	syncMembership(data, gm);
	syncMembership(data, player);
	store.__setData(data);
});
afterEach(() => {
	store.__setData(null);
	fs.rmSync(keyDir, { recursive: true, force: true });
	delete process.env.LEDGER_KEY_FILE;
	resetKeyCache();
});

const T0 = Date.parse('2026-12-04T12:00:00Z');
const codeAt = (base32: string, t: number) => new TOTP({ secret: Secret.fromBase32(base32), digits: 6, period: 30, algorithm: 'SHA1' }).generate({ timestamp: t });
const baseOf = (manualKey: string) => manualKey.replace(/ /g, '');

describe('password policy', () => {
	it('needs 8 characters and allows long passphrases', () => {
		expect(passwordProblem('Tr0ub4!', null)).toMatch(/at least 8/);
		expect(passwordProblem('violet harbour lantern', null)).toBeNull();
		expect(passwordProblem('x'.repeat(257), null)).toMatch(/at most 256/);
	});
	it('rejects common, contextual, repetitive and sequential passwords', () => {
		expect(passwordProblem('password123', null)).toMatch(/too common/);
		expect(passwordProblem('Password1!', null)).toMatch(/too common/);
		expect(passwordProblem('iloveyou2', null)).toMatch(/too common/);
		expect(passwordProblem('ada.lovelace', null, { username: 'ada', name: 'Ada Lovelace' })).toMatch(/name/);
		expect(passwordProblem('ada@example.test', null, { email: 'ada@example.test' })).toMatch(/email/);
		expect(passwordProblem('aaaaaaaaaaaa', null)).toMatch(/repetitive/);
		expect(passwordProblem('abcdefghijk', null)).toMatch(/sequence/);
		expect(passwordProblem('qwertyuiop', null)).toMatch(/sequence|common/);
		expect(passwordProblem('ada', null, 'ada')).toMatch(/at least/);
	});
});

describe('secret box', () => {
	it('round-trips, binds to its context and survives a reload of the key file', () => {
		const s = seal('JBSWY3DPEHPK3PXP', 'mfa-secret:u-g');
		expect(s).toMatch(/^v1\./);
		expect(s).not.toContain('JBSWY3DPEHPK3PXP');
		expect(open(s, 'mfa-secret:u-g')).toBe('JBSWY3DPEHPK3PXP');
		expect(open(s, 'mfa-secret:u-p')).toBeNull();
		expect(open(s.slice(0, -2) + 'AA', 'mfa-secret:u-g')).toBeNull();
		expect(fs.statSync(process.env.LEDGER_KEY_FILE!).mode & 0o777).toBe(0o600);
		resetKeyCache();
		expect(open(s, 'mfa-secret:u-g')).toBe('JBSWY3DPEHPK3PXP');
	});
	it('prefers LEDGER_SECRET_KEY, and a different key opens nothing', () => {
		process.env.LEDGER_SECRET_KEY = 'a'.repeat(40);
		resetKeyCache();
		const s = seal('hello', 'ctx');
		process.env.LEDGER_SECRET_KEY = 'b'.repeat(40);
		resetKeyCache();
		expect(open(s, 'ctx')).toBeNull();
		delete process.env.LEDGER_SECRET_KEY;
	});
});

describe('two-factor', () => {
	it('enrols after a correct code, stores the secret encrypted and recovery codes hashed', async () => {
		const e = await startEnrollment(gm, 'Salt & Iron', T0);
		expect(e.uri).toMatch(/^otpauth:\/\/totp\/Salt%20%26%20Iron:ada\?/);
		expect(e.qrSvg).toMatch(/^<svg/);
		const base = baseOf(e.manualKey);
		expect(confirmEnrollment(data, gm, e.token, '000000', T0)).toEqual({ ok: false, error: 'code' });
		const r = confirmEnrollment(data, gm, e.token, codeAt(base, T0), T0);
		expect(r.ok).toBe(true);
		if (!r.ok) return;
		expect(r.recoveryCodes).toHaveLength(10);
		expect(r.recoveryCodes[0]).toMatch(/^[0-9a-z]{4}-[0-9a-z]{4}-[0-9a-z]{4}-[0-9a-z]{4}$/);
		const m = mfaOf(data, gm.id)!;
		expect(JSON.stringify(m)).not.toContain(base);
		expect(JSON.stringify(m)).not.toContain(r.recoveryCodes[0]);
		expect(m.recoveryCodes[0].hash).toBe(hashCode(r.recoveryCodes[0]));
		expect(confirmEnrollment(data, gm, e.token, codeAt(base, T0), T0)).toEqual({ ok: false, error: 'enabled' });
	});

	it('refuses an expired setup or one sealed for another account', async () => {
		const e = await startEnrollment(gm, 'L', T0);
		const base = baseOf(e.manualKey);
		const later = T0 + 31 * 60_000;
		expect(confirmEnrollment(data, gm, e.token, codeAt(base, later), later)).toEqual({ ok: false, error: 'expired' });
		expect(confirmEnrollment(data, player, e.token, codeAt(base, T0), T0)).toEqual({ ok: false, error: 'expired' });
	});

	it('accepts a code once, allows one step of drift, and uses up recovery codes', async () => {
		const e = await startEnrollment(gm, 'L', T0);
		const base = baseOf(e.manualKey);
		const r = confirmEnrollment(data, gm, e.token, codeAt(base, T0), T0);
		if (!r.ok) throw new Error('enrol');
		const t1 = T0 + 60_000;
		expect(verifyMfa(data, gm, codeAt(base, t1), t1)).toMatchObject({ ok: true, method: 'totp' });
		expect(verifyMfa(data, gm, codeAt(base, t1), t1)).toEqual({ ok: false, reason: 'replay' });
		const t2 = T0 + 180_000;
		expect(verifyMfa(data, gm, codeAt(base, t2 - 30_000), t2)).toMatchObject({ ok: true });
		expect(verifyMfa(data, gm, codeAt(base, t2 - 120_000), t2 + 1)).toMatchObject({ ok: false });
		expect(verifyMfa(data, gm, r.recoveryCodes[3].toUpperCase(), t2)).toEqual({ ok: true, method: 'recovery', remaining: 9 });
		expect(verifyMfa(data, gm, r.recoveryCodes[3], t2)).toEqual({ ok: false, reason: 'code' });
		const fresh = regenerateRecoveryCodes(data, gm.id)!;
		expect(verifyMfa(data, gm, r.recoveryCodes[4], t2)).toEqual({ ok: false, reason: 'code' });
		expect(verifyMfa(data, gm, fresh[0], t2)).toMatchObject({ ok: true, remaining: 9 });
	});

	it('reports an unreadable secret (lost key) while recovery codes still work', async () => {
		const e = await startEnrollment(gm, 'L', T0);
		const r = confirmEnrollment(data, gm, e.token, codeAt(baseOf(e.manualKey), T0), T0);
		if (!r.ok) throw new Error('enrol');
		process.env.LEDGER_SECRET_KEY = 'z'.repeat(40);
		resetKeyCache();
		expect(verifyMfa(data, gm, '123456', T0 + 60_000)).toEqual({ ok: false, reason: 'unreadable' });
		expect(verifyMfa(data, gm, r.recoveryCodes[0], T0)).toMatchObject({ ok: true, method: 'recovery' });
		delete process.env.LEDGER_SECRET_KEY;
	});

	it('is removed with the account and by a reset', async () => {
		const e = await startEnrollment(player, 'L', T0);
		confirmEnrollment(data, player, e.token, codeAt(baseOf(e.manualKey), T0), T0);
		expect(mfaEnabled(data, player.id)).toBe(true);
		expect(removeMfa(data, player.id)).toBe(true);
		expect(removeMfa(data, player.id)).toBe(false);
		const e2 = await startEnrollment(player, 'L', T0);
		confirmEnrollment(data, player, e2.token, codeAt(baseOf(e2.manualKey), T0), T0);
		removeAccount(data, player.id);
		expect(data.mfa).toHaveLength(0);
	});
});

describe('security policy', () => {
	it('always requires two-factor for the Master User; others by type, role or their own switch', () => {
		expect(defaultPolicy({}).mfa).toEqual({ master_user: 'required', operator_user: 'optional', standard_user: 'optional' });
		expect(mfaRequiredFor(data, gm)).toBe(false);
		expect(mfaRequirementOf(data, { ...gm, accountType: 'master_user' })).toBe('master');
		expect(mfaRequirementOf(data, { ...player, mfaRequired: true })).toBe('account');
		data.roles.find((r) => r.id === GM_ROLE_ID)!.requireMfa = true;
		expect(mfaRequirementOf(data, gm)).toBe('role');
		expect(mfaRequirementOf(data, player)).toBeNull();
		saveSecuritySettings(data, { mfa: { master_user: 'optional', operator_user: 'optional', standard_user: 'required' }, sessionDays: 9999 });
		const p = securityPolicy(data, {});
		expect(p.mfa).toEqual({ master_user: 'required', operator_user: 'optional', standard_user: 'required' });
		expect(mfaRequirementOf(data, player)).toBe('type');
		expect(p.sessionDays).toBe(14); // out of range: the default
		expect(defaultPolicy({ SESSION_IDLE_HOURS: '12', SESSION_DAYS: '3' })).toMatchObject({ sessionIdleHours: 12, sessionDays: 3 });
	});

	it('prunes audit events past the retention period', () => {
		data.auditLog.push({ id: 'a-old', at: '2020-01-01T00:00:00Z', actorId: null, action: 'x', targetId: null, detail: '', ip: null });
		saveSecuritySettings(data, { auditRetentionDays: 30 });
		audit(data, { actor: gm, action: 'y' });
		expect(data.auditLog.map((a) => a.action)).toEqual(['y']);
	});
});

describe('persistent throttling', () => {
	it('locks progressively and the locks expire', () => {
		const t = { key: 'acct:u', failures: 0, firstAt: '', lastAt: new Date(T0).toISOString(), lockedUntil: null };
		const locks: number[] = [];
		for (let i = 1; i <= 25; i++) {
			const s = countFailure(t, RULES.account, T0);
			if (s) locks.push(s);
		}
		expect(locks).toEqual([60, 300, 900, 3600, 3600]);
		expect(lockLeft(t, T0)).toBe(3600);
		expect(lockLeft(t, T0 + 3600_001)).toBe(0);
	});

	it('counts per account and per address, stored with the ledger, cleared by success', () => {
		const keys = [accountKey(gm.id), ipKey('203.0.113.9')];
		for (let i = 0; i < 4; i++) recordFailure(data, keys, T0);
		expect(throttleWait(data, keys, T0)).toBe(0);
		expect(recordFailure(data, keys, T0)).toEqual({ [accountKey(gm.id)]: 60 });
		expect(throttleWait(data, [accountKey(gm.id)], T0)).toBe(60);
		expect(throttleWait(data, [ipKey('203.0.113.9')], T0)).toBe(0);
		expect(throttleWait(data, keys, T0 + 61_000)).toBe(0);
		clearFailures(data, accountKey(gm.id));
		expect(data.authThrottles.map((t) => t.key)).toEqual([ipKey('203.0.113.9')]);
		expect(validateLedger(data)).toEqual([]);
	});

	it('treats unknown names the same way, in memory', () => {
		for (let i = 0; i < 4; i++) expect(unknownFailure('ghost', T0)).toBe(0);
		expect(unknownFailure('ghost', T0)).toBe(60);
		expect(unknownWait('ghost', T0)).toBe(60);
		expect(data.authThrottles).toHaveLength(0);
	});

	it('forgets quiet counters after a day', () => {
		const keys = [accountKey(gm.id)];
		for (let i = 0; i < 4; i++) recordFailure(data, keys, T0);
		const next = T0 + 25 * 3600_000;
		expect(recordFailure(data, keys, next)).toEqual({});
		expect(data.authThrottles[0].failures).toBe(1);
	});
});

describe('sessions', () => {
	it('end after the idle timeout and list without exposing ids', () => {
		const now = Date.now();
		const a = startSession(gm, { ip: '1.2.3.4', userAgent: 'Mozilla/5.0 (Windows NT 10.0) Firefox/140.0', mfa: true }, now);
		startSession(gm, { ip: '5.6.7.8', userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Safari/604.1' }, now);
		const current = resolveSession(a.token, now)!.session;
		const rows = sessionsOf(data, gm.id, current.id, now);
		expect(rows.map((r) => [r.device, r.current, r.mfa])).toEqual([
			['Firefox on Windows', true, true],
			['Safari on iOS', false, false]
		]);
		expect(JSON.stringify(rows)).not.toContain(current.id);
		expect(rows[0].ref).toBe(sessionRef(current.id));
		saveSecuritySettings(data, { sessionIdleHours: 2 });
		expect(resolveSession(a.token, now + 3 * 3600_000)).toBeNull();
		expect(data.sessions.some((s) => s.id === current.id)).toBe(false);
	});

	it('sign out others keeps the current one', () => {
		const now = Date.now();
		const a = startSession(gm, { ip: null, userAgent: null }, now);
		startSession(gm, { ip: null, userAgent: null }, now);
		const id = resolveSession(a.token, now)!.session.id;
		expect(revokeSessions(data, gm.id, id)).toBe(1);
		expect(data.sessions.map((s) => s.id)).toEqual([id]);
	});
});

describe('data version 14', () => {
	it('adds the security tables and keeps accounts and passwords', () => {
		const v13 = { ...structuredClone(data), version: 13 } as Record<string, unknown> & { version: number };
		delete v13.mfa;
		delete v13.authThrottles;
		delete v13.securitySettings;
		const up = securityUpgrade(v13);
		expect(up).toMatchObject({ version: 14, mfa: [], authThrottles: [], securitySettings: [] });
		expect(up.credentials).toEqual(data.credentials);
		expect(CURRENT_VERSION).toBeGreaterThanOrEqual(14);
		expect(migrate(v13)!.data.version).toBe(CURRENT_VERSION);
	});

	it('round-trips through PostgreSQL', async () => {
		const t = await testDb();
		try {
			const e = await startEnrollment(gm, 'L', T0);
			confirmEnrollment(data, gm, e.token, codeAt(baseOf(e.manualKey), T0), T0);
			recordFailure(data, [accountKey(player.id), ipKey('198.51.100.7')], T0);
			saveSecuritySettings(data, { mfa: { standard_user: 'required' } });
			await t.db.transaction().execute(async (trx) => {
				await applyChanges(trx, diff(data));
				await setDataVersion(trx, CURRENT_VERSION);
			});
			const back = (await loadLedger(t.db))!.data;
			expect(back.mfa).toEqual(data.mfa);
			expect(back.authThrottles).toEqual(data.authThrottles);
			expect(back.securitySettings).toEqual(data.securitySettings);
		} finally {
			await t.close();
		}
	});
});

describe('data version 15', () => {
	/** Accounts as version 14 stored them. */
	const old = (id: string, systemRole: string, createdAt = '2026-01-01T00:00:00Z') => ({ id, name: id, handle: id, systemRole, status: 'active', createdAt });
	const v14 = (auditLog: unknown[]) => ({ version: 14, users: [old('u-g', 'game_master'), old('u-p', 'player'), old('u-b', 'game_master', '2020-01-01T00:00:00Z')], credentials: ['u-g', 'u-p', 'u-b'].map((userId) => ({ userId, passwordHash: 'x', updatedAt: '' })), auditLog });
	type Out = { users: { id: string; systemRole: string }[]; credentials: unknown[]; auditLog: { action: string }[] };
	it('makes the Game Master who ran setup the Campaign Owner, and only them', () => {
		const from = v14([{ id: 'a-s', at: '2026-01-01T00:00:00Z', actorId: 'u-g', action: 'gm.setup', targetId: 'u-g', detail: '', ip: null }]);
		const up = ownerUpgrade(structuredClone(from) as never) as unknown as Out;
		expect(up.users.filter((u) => u.systemRole === 'campaign_owner').map((u) => u.id)).toEqual(['u-g']);
		expect(up.users.find((u) => u.id === 'u-b')?.systemRole).toBe('game_master');
		expect(up.credentials).toEqual(from.credentials);
		expect(up.auditLog[0].action).toBe('owner.setup');
	});
	it('without a setup entry, the earliest active Game Master with a password', () => {
		const up = ownerUpgrade(v14([]) as never) as unknown as Out;
		expect(up.users.find((u) => u.systemRole === 'campaign_owner')?.id).toBe('u-b');
	});
	it('PostgreSQL allows only one Master User', async () => {
		const t = await testDb();
		try {
			gm.accountType = 'master_user';
			const first = diff(data);
			await t.db.transaction().execute(async (trx) => {
				await applyChanges(trx, first);
				await setDataVersion(trx, CURRENT_VERSION);
			});
			player.accountType = 'master_user';
			const second = diff(data, first.next);
			expect(second.count).toBe(1);
			await expect(t.db.transaction().execute((trx) => applyChanges(trx, second))).rejects.toThrow(/users_one_master/);
		} finally {
			await t.close();
		}
	});
});
