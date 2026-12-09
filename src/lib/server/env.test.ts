import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { codespaceAddress, databaseSource, demoSetting, maxUploadBytes, setupEnabled, uploadDirSetting, validateEnv } from './env';
import { normalizeCode, retireSetupCode, setupCode, setupCodeMatches } from './auth/setup-code';
import { isTransient } from './store';

const KEY = 'q5X7d1m0YQv1b6kq6Jm9b3Qx2S5bQkqf3m0YQv1b6ko='; // 32 bytes base64
const prod = { NODE_ENV: 'production', ORIGIN: 'https://ledger.example.com', DATABASE_URL: 'postgres://ledger:pw@db:5432/campaign_ledger', ENCRYPTION_KEY: KEY };

describe('database settings', () => {
	it('DATABASE_URL wins over the POSTGRES_* variables', () => {
		expect(databaseSource({ DATABASE_URL: 'postgres://a:b@x/y', POSTGRES_HOST: 'other' })).toEqual({ url: 'postgres://a:b@x/y', from: 'DATABASE_URL' });
	});
	it('builds a connection string from the parts, escaping the password', () => {
		const s = databaseSource({ POSTGRES_HOST: 'campaign-ledger-db', POSTGRES_USER: 'ledger', POSTGRES_PASSWORD: 'p@ss:w/rd?#', POSTGRES_DB: 'campaign_ledger' })!;
		expect(s.from).toBe('POSTGRES_*');
		const u = new URL(s.url);
		expect(u.hostname).toBe('campaign-ledger-db');
		expect(u.port).toBe('5432');
		expect(decodeURIComponent(u.password)).toBe('p@ss:w/rd?#');
		expect(u.pathname).toBe('/campaign_ledger');
	});
	it('reads the password from POSTGRES_PASSWORD_FILE and passes sslmode', () => {
		const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'env-')), 'pw');
		fs.writeFileSync(file, 'from-a-file\n');
		const u = new URL(databaseSource({ POSTGRES_HOST: 'db.lan', POSTGRES_PORT: '6543', POSTGRES_PASSWORD_FILE: file, POSTGRES_SSLMODE: 'no-verify' })!.url);
		expect(u.password).toBe('from-a-file');
		expect(u.port).toBe('6543');
		expect(u.searchParams.get('sslmode')).toBe('no-verify');
	});
	it('no host and no URL: no database', () => {
		expect(databaseSource({})).toBeNull();
		expect(databaseSource({ DATABASE_URL: '  ' })).toBeNull();
	});
});

describe('aliases', () => {
	it('INITIAL_SETUP_ENABLED, then GM_SETUP_ENABLED, then ADMIN_SETUP_ENABLED', () => {
		expect(setupEnabled({ INITIAL_SETUP_ENABLED: 'true' })).toBe(true);
		expect(setupEnabled({ GM_SETUP_ENABLED: 'true' })).toBe(true);
		expect(setupEnabled({ INITIAL_SETUP_ENABLED: 'false', GM_SETUP_ENABLED: 'true' })).toBe(false);
		expect(setupEnabled({ INITIAL_SETUP_ENABLED: '', GM_SETUP_ENABLED: 'true' })).toBe(true);
	});
	it('DEMO_MODE over LEDGER_DEMO, UPLOAD_DIR over LEDGER_UPLOADS', () => {
		expect(demoSetting({ DEMO_MODE: 'false', LEDGER_DEMO: 'true' })).toBe('false');
		expect(demoSetting({ LEDGER_DEMO: 'true' })).toBe('true');
		expect(uploadDirSetting({ UPLOAD_DIR: '/app/uploads', LEDGER_UPLOADS: '/data/uploads' })).toBe('/app/uploads');
	});
	it('MAX_UPLOAD_SIZE_MB in bytes, ignoring nonsense', () => {
		expect(maxUploadBytes({ MAX_UPLOAD_SIZE_MB: '50' })).toBe(50 * 1024 * 1024);
		expect(maxUploadBytes({ MAX_UPLOAD_SIZE_MB: 'lots' })).toBeNull();
		expect(maxUploadBytes({})).toBeNull();
	});
});

describe('start-up validation', () => {
	it('a complete production configuration passes', () => {
		expect(validateEnv(prod)).toEqual({ errors: [], warnings: [] });
	});
	it('production needs a database, never the JSON file', () => {
		const { DATABASE_URL: _, ...rest } = prod;
		expect(validateEnv(rest).errors.join(' ')).toMatch(/No database configured/);
	});
	it('production needs a key or a key file; ORIGIN is only recommended', () => {
		const r = validateEnv({ NODE_ENV: 'production', DATABASE_URL: prod.DATABASE_URL });
		expect(r.errors).toHaveLength(1);
		expect(r.errors[0]).toMatch(/ENCRYPTION_KEY/);
		expect(r.warnings.some((w) => w.startsWith('ORIGIN is not set'))).toBe(true);
		// scripts/codespace.sh: a key file in .ledger/, made on first start
		expect(validateEnv({ NODE_ENV: 'production', DATABASE_URL: prod.DATABASE_URL, ENCRYPTION_KEY_FILE: '/workspaces/x/.ledger/encryption.key' }).errors).toEqual([]);
	});
	it('in a GitHub Codespace the forwarded address stands in for ORIGIN', () => {
		const cs = { CODESPACE_NAME: 'Fuzzy-Tribble-x7', GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN: 'app.github.dev' };
		expect(codespaceAddress({ ...cs, PORT: '3000' })).toBe('https://fuzzy-tribble-x7-3000.app.github.dev');
		expect(codespaceAddress({ CODESPACE_NAME: 'x' })).toBeNull();
		const r = validateEnv({ NODE_ENV: 'production', DATABASE_URL: prod.DATABASE_URL, ENCRYPTION_KEY_FILE: '/k', ...cs });
		expect(r.warnings.some((w) => w.startsWith('ORIGIN is not set'))).toBe(false);
	});
	it('development needs none of them', () => {
		expect(validateEnv({}).errors).toEqual([]);
	});
	it('rejects a malformed ORIGIN, key, port or upload size', () => {
		expect(validateEnv({ ...prod, ORIGIN: 'https://ledger.example.com/' }).errors).toHaveLength(1);
		expect(validateEnv({ ...prod, ENCRYPTION_KEY: 'short' }).errors).toHaveLength(1);
		expect(validateEnv({ ...prod, DATABASE_URL: 'mysql://x' }).errors).toHaveLength(1);
		expect(validateEnv({ ...prod, POSTGRES_PORT: 'five', DATABASE_URL: '', POSTGRES_HOST: 'db' }).errors.length).toBeGreaterThan(0);
		expect(validateEnv({ ...prod, MAX_UPLOAD_SIZE_MB: '0' }).errors).toHaveLength(1);
		expect(validateEnv({ ...prod, INITIAL_SETUP_TOKEN: 'abc' }).errors).toHaveLength(1);
	});
	it('never puts a secret value into a message', () => {
		const r = validateEnv({ ...prod, ORIGIN: 'nope', DATABASE_URL: 'postgres://ledger:hunter2-secret@:5432/x' });
		expect(JSON.stringify(r)).not.toContain('hunter2-secret');
	});
});

describe('setup code', () => {
	it('is random, readable, and matches however it is typed', () => {
		retireSetupCode();
		const code = setupCode({});
		expect(code).toMatch(/^([A-Z2-9]{4}-){4}[A-Z2-9]{4}$/);
		expect(setupCodeMatches(code.toLowerCase(), {})).toBe(true);
		expect(setupCodeMatches(normalizeCode(code), {})).toBe(true);
		expect(setupCodeMatches('', {})).toBe(false);
		expect(setupCodeMatches('AAAA-AAAA-AAAA-AAAA-AAAA', {})).toBe(false);
		retireSetupCode();
		expect(setupCode({})).not.toBe(code);
	});
	it('INITIAL_SETUP_TOKEN fixes it', () => {
		const env = { INITIAL_SETUP_TOKEN: 'my-scripted-install-token' };
		expect(setupCodeMatches('MY-SCRIPTED-INSTALL-TOKEN', env)).toBe(true);
		expect(setupCodeMatches('my-other-token-entirely', env)).toBe(false);
	});
});

describe('saving through a database restart', () => {
	it('retries connection problems but not data errors', () => {
		expect(isTransient(Object.assign(new Error('connect ECONNREFUSED'), { code: 'ECONNREFUSED' }))).toBe(true);
		expect(isTransient(Object.assign(new Error('terminating connection due to administrator command'), { code: '57P01' }))).toBe(true);
		expect(isTransient(Object.assign(new Error('connection failure'), { code: '08006' }))).toBe(true);
		expect(isTransient(new Error('Connection terminated unexpectedly'))).toBe(true);
		expect(isTransient(Object.assign(new Error('violates foreign key constraint'), { code: '23503' }))).toBe(false);
		expect(isTransient(Object.assign(new Error('syntax error'), { code: '42601' }))).toBe(false);
	});
});
