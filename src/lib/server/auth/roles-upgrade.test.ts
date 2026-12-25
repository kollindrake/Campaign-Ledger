import { themesUpgrade } from '../migrations';
import { describe, expect, it } from 'vitest';
import { EVERYONE_ID, permissionsIn } from '#lib/permissions';
import type { LedgerData } from '#lib/types';
import { canView, canViewDirectory, mayEntry, PUBLIC_VIEWER } from '../access';
import { validateLedger } from '../db/validate';
import { CURRENT_VERSION, migrate } from '../migrations';
import { createSeed } from '../seed';
import * as store from '../store';
import { accountType, isAdministrator, serverMask } from './roles';
import { AGM_ROLE_ID, GM_ROLE_ID } from './roles-upgrade';

// Data version 19: Campaign Owner, Game Master, Assistant Game Master and
// Player accounts become account types plus roles. Everyone keeps what they
// could do; ids, passwords, two-factor and history stay as they were.

const SLUG = 'long-spring';
/** The demo ledger as version 18 stored it, with one account per old role. */
function v18(over: { assistantsManage?: boolean; imports?: boolean } = {}) {
	const { roles: _r, ...seed } = structuredClone(createSeed(Date.parse('2026-12-01T00:00:00Z')));
	const d = seed as unknown as Record<string, any> & { version: number };
	d.version = 18;
	const role: Record<string, string> = { 'u-ines': 'campaign_owner', 'u-mira': 'game_master', 'u-tibor': 'assistant_game_master' };
	const c = d.campaigns.find((x: { slug: string }) => x.slug === SLUG);
	c.members = c.members.filter((m: { userId: string }) => !role[m.userId]).concat(Object.keys(role).map((userId) => ({ userId, role: 'gm' })));
	d.users.push({ id: 'u-pat', name: 'Pat', handle: 'pat' });
	c.members.push({ userId: 'u-pat', role: 'player' });
	// an account labelled GM that never was one in the campaign, and an old-data player who was
	d.users.push({ id: 'u-label', name: 'Label', handle: 'label' }, { id: 'u-quiet', name: 'Quiet', handle: 'quiet' });
	role['u-label'] = 'game_master';
	c.members.push({ userId: 'u-label', role: 'player' }, { userId: 'u-quiet', role: 'gm' });
	for (const u of d.users) {
		delete u.accountType;
		delete u.roleIds;
		Object.assign(u, { systemRole: role[u.id] ?? 'player', status: 'active' });
	}
	c.maps = { ...(c.maps ?? {}), assistantsManage: over.assistantsManage ?? true };
	c.imports = { assistantGameMasters: over.imports ?? false };
	for (const x of d.directories) {
		delete x.permissions;
		x.visibility = 'members';
	}
	const own = d.directories.filter((x: { worldId: string; parentId: string | null }) => x.worldId === c.worldId && !x.parentId);
	own[0].visibility = 'gm';
	d.credentials = d.users.map((u: { id: string }) => ({ userId: u.id, passwordHash: `hash-${u.id}`, updatedAt: '2026-12-01T00:00:00Z' }));
	d.mfa = [{ id: 'mfa-1', userId: 'u-ines', secret: 'sealed', label: 'Phone', createdAt: '2026-12-01T00:00:00Z', recoveryCodes: [] }];
	d.auditLog = [{ id: 'a-1', at: '2026-12-01T00:00:00Z', actorId: 'u-ines', actorName: 'Inés', actorRole: 'campaign_owner', action: 'owner.setup', targetId: 'u-ines', targetName: 'Inés', detail: '', ip: null }];
	d.securitySettings = [{ id: 'security', mfa: { campaign_owner: 'required', game_master: 'required', assistant_game_master: 'optional', player: 'optional' }, sessionDays: 7 }];
	const player = 'u-pat';
	return { d, c, player, gmDir: own[0].id as string, openDir: own[1].id as string };
}
const up = (from: { version: number }) => {
	process.env.LEDGER_CAMPAIGN = SLUG;
	try {
		return migrate(structuredClone(from) as never)!.data as LedgerData;
	} finally {
		delete process.env.LEDGER_CAMPAIGN;
	}
};

describe('upgrading accounts to version 19', () => {
	it('maps old roles to types and roles by what each account could really do', () => {
		const { d } = v18();
		const next = up(d);
		expect(next.version).toBe(CURRENT_VERSION);
		const got = (id: string) => {
			const u = next.users.find((x) => x.id === id)!;
			return [u.accountType, u.roleIds];
		};
		expect(got('u-ines')).toEqual(['master_user', []]);
		expect(got('u-mira')).toEqual(['standard_user', [GM_ROLE_ID]]);
		expect(got('u-tibor')).toEqual(['standard_user', [AGM_ROLE_ID]]);
		expect(got('u-label')).toEqual(['standard_user', []]);
		expect(got('u-quiet')).toEqual(['standard_user', [AGM_ROLE_ID]]);
		expect(got('u-dana')).toEqual(['standard_user', []]);
		expect(next.users.every((u) => !('systemRole' in u))).toBe(true);
	});

	it('makes nobody an Operator User and grants nobody Administrator', () => {
		const next = up(v18().d);
		expect(next.users.filter((u) => accountType(next, u) === 'operator_user')).toEqual([]);
		expect(next.users.filter((u) => isAdministrator(next, u)).map((u) => u.id)).toEqual(['u-ines']);
		expect(next.roles.flatMap((r) => r.permissions)).not.toContain('administrator');
	});

	it('keeps ids, passwords, two-factor and history, and records the change once per account', () => {
		const { d } = v18();
		const next = up(d);
		expect(next.users.map((u) => u.id)).toEqual(d.users.map((u: { id: string }) => u.id));
		expect(next.credentials).toEqual(d.credentials);
		expect(next.mfa).toEqual(d.mfa);
		expect(next.auditLog[0]).toEqual(d.auditLog[0]);
		const moved = next.auditLog.slice(1);
		expect(moved).toHaveLength(next.users.length);
		expect(moved.find((a) => a.targetId === 'u-mira')).toMatchObject({ action: 'account.type-migrated', detail: 'Game Master → Standard User with the Game Master role' });
		expect(moved.find((a) => a.targetId === 'u-ines')?.detail).toBe('Campaign Owner → Master User');
	});

	it('carries the two switches for assistants, and two-factor rules, over to the roles', () => {
		const agm = (o: Parameters<typeof v18>[0]) => {
			const next = up(v18(o).d);
			return next.roles.find((r) => r.id === AGM_ROLE_ID)!.permissions;
		};
		expect(agm({})).toContain('manage_maps');
		expect(agm({})).not.toContain('import_data');
		expect(agm({ assistantsManage: false, imports: true })).not.toContain('manage_maps');
		expect(agm({ assistantsManage: false, imports: true })).toContain('import_data');
		const next = up(v18().d);
		expect(next.roles.find((r) => r.id === GM_ROLE_ID)!.requireMfa).toBe(true);
		expect(!!next.roles.find((r) => r.id === AGM_ROLE_ID)!.requireMfa).toBe(false);
		expect(next.securitySettings[0].sessionDays).toBe(7);
	});

	it('players only see; @everyone gets View Directory and nothing else', () => {
		const next = up(v18().d);
		expect(permissionsIn(serverMask(next, next.users.find((u) => u.id === 'u-dana')!))).toEqual(['view_directory']);
		expect(next.roles.find((r) => r.id === EVERYONE_ID)).toMatchObject({ position: 0, permissions: ['view_directory'] });
	});

	it('a GM-only directory stays closed to players and open to GMs; nothing becomes public', () => {
		const { d, player, gmDir, openDir } = v18();
		const next = up(d);
		store.__setData(next);
		try {
			const c = next.campaigns.find((x) => x.slug === SLUG)!;
			const who = (id: string) => next.users.find((u) => u.id === id)!;
			for (const id of ['u-ines', 'u-mira', 'u-tibor']) expect(canViewDirectory(who(id), c, gmDir), id).toBe(true);
			expect(canViewDirectory(who(player), c, gmDir)).toBe(false);
			expect(canViewDirectory(who(player), c, openDir)).toBe(true);
			expect(next.directories.find((x) => x.id === openDir)!.permissions?.overrides ?? []).toEqual([]);
			expect(next.entries.filter((e) => canView(PUBLIC_VIEWER, c, e))).toEqual([]);
			expect(c.publicSite?.enabled ?? false).toBe(false);
			// GM-only entries: the same split as before
			const secret = next.entries.find((e) => e.worldId === c.worldId && e.visibility === 'gm' && !e.deletedAt)!;
			expect(canView(who('u-mira'), c, secret)).toBe(true);
			expect(canView(who(player), c, secret)).toBe(false);
			expect(mayEntry(who('u-tibor'), c, 'edit_entries', secret)).toBe(true);
		} finally {
			store.__setData(null);
		}
	});

	it('leaves a valid ledger, and does nothing the second time', () => {
		const next = up(v18().d);
		expect(validateLedger(next)).toEqual([]);
		expect(migrate(structuredClone(next) as never)?.data ?? next).toEqual(next);
	});
});

describe('saved themes in the v19 upgrade', () => {
	const theme = (shape: object, headingFont = 'fraunces') => ({ shape: { radius: 10, borderWidth: 1, shadow: 'subtle', navStyle: 'pill', ...shape }, type: { headingFont }, colors: { accent: '#123456' } });
	it('moves only the old default corners, shadow and heading font to the new ones', () => {
		const [r] = themesUpgrade([{ campaignId: 'c', published: { theme: theme({}) }, drafts: [], history: [{ theme: theme({}) }] }]) as any[];
		expect(r.published.theme).toEqual(theme({ radius: 4, shadow: 'hard' }, 'chakra-petch'));
		expect(r.history[0].theme).toEqual(theme({}));
	});
	it('leaves a theme someone shaped themselves alone', () => {
		const mine = { campaignId: 'c', published: { theme: theme({ radius: 14 }) }, drafts: [{ userId: 'u', theme: theme({ shadow: 'none' }) }] };
		expect(themesUpgrade([mine])).toEqual([mine]);
	});
});
