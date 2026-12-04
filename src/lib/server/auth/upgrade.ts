import type { SystemRole, User } from '#lib/types';

// No imports from the rest of the server: the data migrations load this.

// ---------- data version 10 ----------

type Raw = Record<string, unknown> & { version: number };

/**
 * v9 -> v10: accounts. Every existing user keeps its id, display name,
 * bookmarks and memberships, and becomes a *pending* account without a
 * password (there were no passwords before). Game masters become
 * administrators, everyone else players. Usernames are made lowercase and
 * unique. Nobody can sign in until an administrator is set up (which takes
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
		const role: SystemRole = u.systemRole ?? (gm.has(u.id) ? 'admin' : 'player');
		return { ...u, handle, email: u.email ?? null, systemRole: role, status: u.status ?? 'pending', createdAt: u.createdAt ?? at, lastLoginAt: u.lastLoginAt ?? null };
	});
	return { ...d, version: 10, users: next, credentials: d.credentials ?? [], invitations: d.invitations ?? [], sessions: d.sessions ?? [], auditLog: d.auditLog ?? [] };
}
