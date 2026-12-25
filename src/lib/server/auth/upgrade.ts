import type { LegacyRole as SystemRole, User as CurrentUser } from '#lib/types';

// No imports from the rest of the server: the data migrations load this.

/** Accounts as they were up to version 18 (see ./roles-upgrade for 19). */
type User = Omit<CurrentUser, 'accountType' | 'roleIds'> & { systemRole?: SystemRole };

// ---------- data version 10 ----------

type Raw = Record<string, unknown> & { version: number };

/**
 * v9 -> v10: accounts. Every existing user keeps its id, display name,
 * bookmarks and memberships, and becomes a *pending* account without a
 * password (there were no passwords before). Game masters become Game
 * Master accounts, everyone else players. Usernames are made lowercase and
 * unique. Nobody can sign in until a Game Master is set up (which takes
 * over the first GM profile) and invites the others; nothing is created with a
 * default password.
 */
export function accountsUpgrade(d: Raw, at = new Date().toISOString()): Raw {
	const users = (d.users as User[]) ?? [];
	const campaigns = (d.campaigns as { members: { userId: string; role: string }[] }[]) ?? [];
	const worlds = (d.worlds as { members: { userId: string; role: string }[] }[]) ?? [];
	const gm = new Set([
		...campaigns.flatMap((c) => c.members.filter((m) => m.role === 'gm').map((m) => m.userId)),
		...worlds.flatMap((w) => w.members.filter((m) => m.role === 'owner' || m.role === 'gm').map((m) => m.userId))
	]);
	const taken = new Set<string>();
	const next = users.map((u) => {
		let base = String(u.handle ?? '').trim().toLowerCase().replace(/[^a-z0-9._-]/g, '').replace(/^[._-]+/, '');
		if (base.length < 3) base = (base + 'user').slice(0, 32);
		base = base.slice(0, 28);
		let handle = base;
		for (let n = 2; taken.has(handle); n++) handle = `${base}-${n}`;
		taken.add(handle);
		const role: SystemRole = u.systemRole ?? (gm.has(u.id) ? 'game_master' : 'player');
		return { ...u, handle, email: u.email ?? null, systemRole: role, status: u.status ?? 'pending', createdAt: u.createdAt ?? at, lastLoginAt: u.lastLoginAt ?? null };
	});
	return { ...d, version: 10, users: next, credentials: d.credentials ?? [], invitations: d.invitations ?? [], sessions: d.sessions ?? [], auditLog: d.auditLog ?? [] };
}

// ---------- data version 11 ----------

interface AuditRow {
	actorId: string | null;
	actorName?: string | null;
	actorRole?: string | null;
	targetId: string | null;
	targetName?: string | null;
	action: string;
	detail: string;
}

const NEW_ROLE: Record<string, SystemRole> = { admin: 'game_master', player: 'player', game_master: 'game_master', assistant_game_master: 'assistant_game_master' };
const RENAMED_ACTION: Record<string, string> = { 'admin.setup': 'gm.setup' };

/**
 * v10 -> v11: Game Master roles. 'admin' accounts become 'game_master'
 * (passwords, sessions, invitations and history untouched). Audit entries
 * get the actor's name and role, and the target's name, as snapshots; for
 * entries written before this, that is the account as it is now (the best
 * there is), and "Deleted account" for accounts that are gone.
 */
export function gmRolesUpgrade(d: Raw): Raw {
	const users = ((d.users as User[]) ?? []).map((u) => ({ ...u, systemRole: NEW_ROLE[u.systemRole as string] ?? 'player' }));
	const byId = new Map(users.map((u) => [u.id, u]));
	const name = (id: string | null) => {
		const u = id ? byId.get(id) : undefined;
		return u ? u.name?.trim() || u.handle : id ? 'Deleted account' : null;
	};
	const auditLog = ((d.auditLog as AuditRow[]) ?? []).map((a) => ({
		...a,
		action: RENAMED_ACTION[a.action] ?? a.action,
		detail: a.detail.replace(/first administrator/g, 'first Game Master'),
		actorName: a.actorName ?? name(a.actorId),
		actorRole: a.actorRole ? (NEW_ROLE[a.actorRole] ?? null) : a.actorId ? (byId.get(a.actorId)?.systemRole ?? null) : null,
		targetName: a.targetName ?? name(a.targetId)
	}));
	return { ...d, version: 11, users, auditLog };
}

// ---------- data version 14 ----------

/**
 * v13 -> v14: account security. Three new tables: two-factor enrolments,
 * persistent sign-in throttles and the security settings row (empty: the
 * defaults apply). Accounts, passwords and sessions are kept as they are;
 * existing passwords shorter than the new minimum keep working.
 */
export function securityUpgrade(d: Raw): Raw {
	return { ...d, version: 14, mfa: d.mfa ?? [], authThrottles: d.authThrottles ?? [], securitySettings: d.securitySettings ?? [] };
}

// ---------- data version 15 ----------

/**
 * v14 -> v15: the Campaign Owner. The Game Master who ran setup (the actor of
 * the setup audit entry; failing that, the earliest active Game Master with a
 * password) becomes the Campaign Owner, keeping its id, password, two-factor,
 * sessions, memberships and content. Every other account is untouched. A
 * ledger with no Game Master account yet gets its owner at setup.
 */
export function ownerUpgrade(d: Raw): Raw {
	const users = ((d.users as User[]) ?? []).map((u) => ({ ...u }));
	const withPassword = new Set(((d.credentials as { userId: string }[]) ?? []).map((c) => c.userId));
	const audit = (d.auditLog as { action: string; actorId: string | null }[]) ?? [];
	const already = users.find((u) => u.systemRole === 'campaign_owner');
	if (!already) {
		const setupBy = audit.find((a) => (a.action === 'gm.setup' || a.action === 'admin.setup') && a.actorId)?.actorId;
		const gms = users.filter((u) => u.systemRole === 'game_master' && withPassword.has(u.id));
		const pick =
			gms.find((u) => u.id === setupBy && u.status === 'active') ??
			gms.filter((u) => u.status === 'active').sort((a, b) => String(a.createdAt || '\uffff').localeCompare(String(b.createdAt || '\uffff')))[0];
		if (pick) pick.systemRole = 'campaign_owner';
	}
	const auditLog = ((d.auditLog as Record<string, unknown>[]) ?? []).map((a) => (a.action === 'gm.setup' ? { ...a, action: 'owner.setup' } : a));
	return { ...d, version: 15, users, auditLog };
}
