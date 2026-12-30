import { fail } from '@sveltejs/kit';
import type { RequestEvent } from '@sveltejs/kit';
import { EVERYONE_ID, isPermission, PERMISSIONS } from '#lib/permissions';
import type { LedgerData, User } from '#lib/types';
import { permissionContext } from '#lib/server/context';
import { mutate } from '#lib/server/store';
import { audit } from '#lib/server/auth/accounts';
import { roleAccess } from '#lib/server/auth/member-access';
import { can } from '#lib/server/auth/permissions';
import { clientIp } from '#lib/server/auth/request';
import { assignedRoles, createRole, deleteRole, isAdministrator, moveRole, NAME_MAX, rankOf, roleBlocked, sortedRoles, updateRole, type RoleInput } from '#lib/server/auth/roles';
import { newId } from '#lib/server/auth/tokens';
import { avatarFor } from '#lib/server/avatars';

// Campaign Settings → Accounts & Roles → Roles: Manage Roles. The rules (a
// role must sit below the editor's own highest one, and nobody grants what
// they don't have) are in #lib/server/auth/roles and run inside each write.

export const load = ({ params, locals, url }) => {
	const { data, campaign, viewer } = permissionContext(params.campaign, locals.viewer, 'manage_roles');
	const roles = sortedRoles(data).map((r) => {
		const members = r.id === EVERYONE_ID ? data.users : data.users.filter((u) => u.roleIds?.includes(r.id));
		return {
			id: r.id,
			name: r.name,
			position: r.position,
			color: r.color,
			hoist: r.hoist,
			requireMfa: !!r.requireMfa,
			permissions: r.permissions,
			everyone: r.id === EVERYONE_ID,
			memberCount: members.length,
			members: r.id === EVERYONE_ID ? [] : members.slice(0, 40).map((u) => ({ id: u.id, name: u.name || u.handle, avatar: avatarFor(data, u.id) })),
			/** why the viewer can't change it, or null */
			blocked: roleBlocked(data, viewer, r)
		};
	});
	const wanted = url.searchParams.get('role');
	const rank = rankOf(data, viewer);
	const selected = roles.some((r) => r.id === wanted) ? wanted! : (roles[0]?.id ?? EVERYONE_ID);
	const role = data.roles.find((r) => r.id === selected);
	return {
		roles,
		selected,
		/** where members with this role can go, and why */
		directories: role ? roleAccess(data, viewer, campaign, role) : [],
		creating: url.searchParams.get('new') !== null,
		permissions: PERMISSIONS.map((p) => ({ ...p, held: can(viewer, p.id, data) })),
		nameMax: NAME_MAX,
		me: {
			/** null: the Master User, who has no rank limit */
			rank: Number.isFinite(rank) ? rank : null,
			top: assignedRoles(data, viewer)[0]?.name ?? null,
			administrator: isAdministrator(data, viewer)
		}
	};
};

type Ev = RequestEvent<{ campaign: string }>;

async function begin(event: Ev) {
	const { viewer } = permissionContext(event.params.campaign, event.locals.viewer, 'manage_roles');
	return { form: await event.request.formData(), id: viewer.id, ip: clientIp(event) };
}

const inputOf = (form: FormData): RoleInput => {
	const color = String(form.get('color') ?? '').trim().toLowerCase();
	return {
		name: String(form.get('name') ?? '').trim().replace(/\s+/g, ' '),
		permissions: form.getAll('permissions').filter(isPermission),
		color: form.get('useColor') === 'on' && color ? color : null,
		hoist: form.get('hoist') === 'on',
		confirmAdministrator: form.get('confirmAdministrator') === 'on'
	};
};

/** The actor as the ledger has them now; the rules read their current roles. */
const actorIn = (d: LedgerData, id: string): User => d.users.find((u) => u.id === id)!;

export const actions = {
	create: async (event) => {
		const { form, id, ip } = await begin(event);
		const input = inputOf(form);
		const r = mutate((d) => {
			const actor = actorIn(d, id);
			const made = createRole(d, actor, input, newId('role'));
			if ('error' in made) return made;
			audit(d, { actor, action: 'role.created', targetName: made.role.name, detail: `${made.role.name}: ${made.role.permissions.length} permission${made.role.permissions.length === 1 ? '' : 's'}`, ip });
			return made;
		});
		if ('error' in r) return fail(400, { error: r.error, form: 'create' });
		return { message: `Created “${r.role.name}”. It starts just above @everyone; move it up if it should outrank other roles.`, select: r.role.id };
	},

	update: async (event) => {
		const { form, id, ip } = await begin(event);
		const roleId = String(form.get('id') ?? '');
		const r = mutate((d) => {
			const actor = actorIn(d, id);
			const saved = updateRole(d, actor, roleId, inputOf(form));
			if (!('error' in saved) && saved.changes.length) audit(d, { actor, action: 'role.updated', targetName: saved.role.name, detail: `${saved.role.name}: ${saved.changes.join('; ')}`, ip });
			return saved;
		});
		if ('error' in r) return fail(400, { error: r.error, form: roleId });
		return { message: r.changes.length ? `Saved “${r.role.name}”.` : 'Nothing changed.', select: roleId };
	},

	/** A new place in the list: 1 is just above @everyone. */
	move: async (event) => {
		const { form, id, ip } = await begin(event);
		const r = mutate((d) => {
			const actor = actorIn(d, id);
			const moved = moveRole(d, actor, String(form.get('id') ?? ''), Number(form.get('to')));
			if (!('error' in moved) && moved.from !== moved.role.position) audit(d, { actor, action: 'role.moved', targetName: moved.role.name, detail: `${moved.role.name}: position ${moved.from} → ${moved.role.position}`, ip });
			return moved;
		});
		if ('error' in r) return fail(400, { error: r.error });
		return { message: `Moved “${r.role.name}”.` };
	},

	delete: async (event) => {
		const { form, id, ip } = await begin(event);
		const r = mutate((d) => {
			const actor = actorIn(d, id);
			const gone = deleteRole(d, actor, String(form.get('id') ?? ''));
			if (!('error' in gone)) audit(d, { actor, action: 'role.deleted', targetName: gone.role.name, detail: `${gone.role.name}: taken from ${gone.members} member${gone.members === 1 ? '' : 's'}`, ip });
			return gone;
		});
		if ('error' in r) return fail(400, { error: r.error });
		return { message: `Deleted “${r.role.name}”.`, deleted: true };
	}
};
