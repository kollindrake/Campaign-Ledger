import { publicSettings } from '#lib/server/public-site';
import { error, fail, redirect } from '@sveltejs/kit';
import type { RequestEvent } from '@sveltejs/kit';
import { KINDS } from '#lib/nav';
import { bit, DIRECTORY_PERMISSIONS, EVERYONE_ID, permissionLabel, permissionsIn } from '#lib/permissions';
import { refIds, toMarkdown } from '#lib/richtext';
import type { Campaign, Directory, LedgerData, MemberRole, User } from '#lib/types';
import { canView, canViewDirectory, directoryIdOf, everyoneSeesDirectory, hasSecret, isPublic, may, visibleEntries } from '#lib/server/access';
import { audit } from '#lib/server/auth/accounts';
import { campaignWide, reasonsIn } from '#lib/server/auth/member-access';
import { clientIp } from '#lib/server/auth/request';
import {
	customizeDirectory,
	directoriesById,
	directoryMask,
	effectiveOverrides,
	isAdministrator,
	isMaster,
	outranks,
	overrideSource,
	resyncDirectory,
	roleBlocked,
	roleMask,
	setOverride,
	sortedRoles
} from '#lib/server/auth/roles';
import { mutate } from '#lib/server/store';
import { campaignContext } from '#lib/server/context';
import {
	childDirectories,
	deleteDirectory,
	DIR_CHILD_MAX,
	directoryPath,
	levelFull,
	movedNote,
	moveDirectory,
	privateOverrides,
	readDirectoryForm,
	saveLanding,
	setArchived,
	sortByName,
	subtreeIds,
	updateDirectory
} from '#lib/server/directories';
import { folderOptions } from '#lib/server/directory';
import { templatesOf } from '#lib/server/templates';
import { nameLookup, toNameLinks } from '#lib/wikilinks';

// Directory Manager → one directory: name, address, icon, colour,
// description, landing page, default kind and template for new entries, where
// it sits, archive, delete (Manage Directories here), and its permissions:
// Allow, Inherit or Deny for a role or a member, synced with the parent or
// customized (Manage Roles; the rules are in #lib/server/auth/roles).

function context(params: { campaign: string; dirId: string }, viewer: App.Locals['viewer'], need?: 'manage' | 'permit') {
	const ctx = campaignContext(params.campaign, viewer);
	const dir = ctx.data.directories.find((d) => d.id === params.dirId && d.worldId === ctx.campaign.worldId);
	if (!dir || !canViewDirectory(viewer, ctx.campaign, dir.id)) error(404, 'Not found');
	const manage = may(viewer, ctx.campaign, 'manage_directories', dir.id);
	const permit = may(viewer, ctx.campaign, 'manage_roles');
	if (need ? !{ manage, permit }[need] : !manage && !permit) error(404, 'Not found');
	return { ...ctx, dir, manage, permit };
}

/** The Permissions panel: the overrides in force, whose they are, and who could be added. */
function permissionsOf(data: LedgerData, campaign: Campaign, viewer: User, dir: Directory, permit: boolean) {
	const byId = directoriesById(data);
	const source = overrideSource(dir, byId);
	const list = source.permissions?.overrides ?? [];
	const parent = dir.parentId ? byId.get(dir.parentId) : undefined;
	const visibleName = (d: Directory | undefined) => (d && canViewDirectory(viewer, campaign, d.id) ? d.name : 'a directory you can’t open');
	const role = (r: MemberRole) => ({
		type: 'role' as const,
		id: r.id,
		name: r.name,
		color: r.color,
		administrator: r.permissions.includes('administrator'),
		result: permissionsIn(roleMask(data, r, list)),
		blocked: roleBlocked(data, viewer, r)
	});
	const member = (u: User) => ({
		type: 'member' as const,
		id: u.id,
		name: u.name || u.handle,
		color: null,
		administrator: isAdministrator(data, u),
		result: permissionsIn(directoryMask(data, u, dir.id, byId)),
		// who a member is and why they get what they get: for Manage Roles, or about yourself
		reasons: reasonsIn(data, viewer, campaign, u, dir.id),
		campaignWide: campaignWide(u),
		blocked: u.id === viewer.id && !isMaster(viewer) ? 'You can’t change your own directory permissions.' : u.id !== viewer.id && !outranks(data, viewer, u) ? `${u.name || u.handle} isn’t ranked below you.` : null
	});
	const set = (type: 'role' | 'member', id: string) => {
		const o = list.find((x) => x.type === type && x.id === id);
		return { allow: o?.allow ?? [], deny: o?.deny ?? [], listed: !!o || id === EVERYONE_ID };
	};
	const targets = [...sortedRoles(data).map((r) => ({ ...role(r), ...set('role', r.id) })), ...(permit ? data.users : data.users.filter((u) => u.id === viewer.id)).map((u) => ({ ...member(u), ...set('member', u.id) }))];
	const held = directoryMask(data, viewer, dir.id, byId);
	return {
		synced: !!dir.parentId && dir.permissions?.synced !== false,
		parent: parent ? { id: canViewDirectory(viewer, campaign, parent.id) ? parent.id : null, name: visibleName(parent) } : null,
		/** where the synced permissions are set */
		source: source.id === dir.id ? null : { id: canViewDirectory(viewer, campaign, source.id) ? source.id : null, name: visibleName(source) },
		/** directories that use the rules set here: a change here changes them too */
		followers: (() => {
			const all = data.directories.filter((d) => d.id !== dir.id && d.permissions?.synced !== false && overrideSource(d, byId).id === dir.id);
			const seen = all.filter((d) => canViewDirectory(viewer, campaign, d.id));
			return { list: seen.map((d) => ({ id: d.id, name: d.name })), hidden: all.length - seen.length };
		})(),
		private: !everyoneSeesDirectory(dir.id),
		targets,
		permissions: DIRECTORY_PERMISSIONS.map((p) => ({ id: p.id, label: p.label, detail: p.detail, held: (held & bit(p.id)) !== 0 })),
		/** entries here that visitors who are not signed in can read, whatever is set above */
		publicEntries: publicSettings(campaign).enabled ? data.entries.filter((e) => directoryIdOf(e) === dir.id && isPublic(e) && canView(viewer, campaign, e)).length : 0
	};
}

export const load = ({ params, locals, url }) => {
	const { data, campaign, viewer, dir, manage, permit } = context(params, locals.viewer);
	const world = campaign.worldId;
	const entries = sortByName(data.entries.filter((e) => e.directoryId === dir.id && canView(viewer, campaign, e)));
	const inside = subtreeIds(data, dir.id);
	const above = directoryPath(data, dir.parentId).filter((d) => canViewDirectory(viewer, campaign, d.id));
	const readable = visibleEntries(data, viewer, campaign);
	return {
		dir: {
			id: dir.id,
			name: dir.name,
			slug: dir.slug,
			icon: dir.icon,
			color: dir.color,
			description: dir.description,
			defaultKind: dir.defaultKind,
			defaultTemplateId: dir.defaultTemplateId ?? null,
			showIndex: dir.showIndex,
			archived: !!dir.archivedAt,
			parentId: dir.parentId,
			landing: toNameLinks(toMarkdown(dir.landing), nameLookup(readable.map((e) => ({ id: e.id, name: e.name, slug: e.slug }))))
		},
		path: above.map((d) => ({ id: d.id, name: d.name })),
		can: {
			manage,
			permit,
			// the landing page text may hold GM secrets, which the editor would show or lose
			landing: manage && (may(viewer, campaign, 'view_hidden', dir.id) || !hasSecret(dir.landing?.content)),
			create: may(viewer, campaign, 'create_entries', dir.id),
			privatize: manage && may(viewer, campaign, 'view_hidden', dir.id)
		},
		permissions: permissionsOf(data, campaign, viewer, dir, permit),
		/** ?member= or ?role=: whose permissions to show first (links from Accounts & Roles) */
		focus: url.searchParams.get('member') ? `member:${url.searchParams.get('member')}` : url.searchParams.get('role') ? `role:${url.searchParams.get('role')}` : null,
		parents: [
			...(may(viewer, campaign, 'manage_directories') || !dir.parentId ? [{ id: '', path: 'World (top level)', full: dir.parentId !== null && !dir.archivedAt && !!levelFull(data, world, null, dir.id) }] : []),
			...folderOptions(data, viewer, campaign)
				.filter((o) => !inside.has(o.id) && (o.id === dir.parentId || may(viewer, campaign, 'manage_directories', o.id)))
				.map((o) => ({ id: o.id, path: o.path, full: o.id !== dir.parentId && !dir.archivedAt && !!levelFull(data, world, o.id, dir.id) }))
		],
		subdirectories: childDirectories(data, world, dir.id, true)
			.filter((d) => canViewDirectory(viewer, campaign, d.id))
			.map((d) => ({ id: d.id, name: d.name, archived: !!d.archivedAt })),
		entries: entries.map((e) => ({ id: e.id, slug: e.slug, name: e.name, kind: KINDS[e.kind].singular, gmOnly: e.visibility === 'gm' })),
		empty: !data.entries.some((e) => e.directoryId === dir.id && !e.deletedAt) && !data.directories.some((d) => d.parentId === dir.id),
		mentionable: readable.map((e) => ({ id: e.id, name: e.name, kind: e.kind, gmOnly: e.visibility === 'gm' })),
		kinds: Object.values(KINDS).map((k) => ({ value: k.kind, label: k.singular })),
		limit: DIR_CHILD_MAX,
		templates: templatesOf(data, world).map((t) => ({ id: t.id, name: t.name, kind: KINDS[t.kind].singular }))
	};
};

type Ev = { params: { campaign: string; dirId: string }; locals: App.Locals; request: Request };

export const actions = {
	save: async ({ params, locals, request }: Ev) => {
		const { data, dir, viewer } = context(params, locals.viewer, 'manage');
		const form = await request.formData();
		// entries are always A to Z: the old per-directory sort stays as it was
		form.set('sort', dir.sort);
		const input = readDirectoryForm(form);
		if ('error' in input) return fail(400, { error: input.error });
		const r = updateDirectory(data, dir.id, viewer.id, input);
		if ('error' in r) return fail(400, { error: r.error });
		return { saved: 'Settings saved.' };
	},
	move: async ({ params, locals, request }: Ev) => {
		const { data, campaign, dir, viewer } = context(params, locals.viewer, 'manage');
		const parentId = String((await request.formData()).get('parentId') ?? '') || null;
		if (parentId !== dir.parentId && !may(viewer, campaign, 'manage_directories', parentId ?? undefined)) return fail(403, { error: 'You can’t manage directories there.' });
		const before = { parentId: dir.parentId, synced: dir.permissions?.synced !== false };
		const r = moveDirectory(data, dir.id, viewer, parentId);
		if ('error' in r) return fail(400, { error: r.error });
		return { saved: `Moved.${movedNote(before, r)}` };
	},
	landing: async ({ params, locals, request }: Ev) => {
		const { data, campaign, dir, viewer } = context(params, locals.viewer, 'manage');
		if (hasSecret(dir.landing?.content) && !may(viewer, campaign, 'view_hidden', dir.id)) return fail(403, { error: 'This landing page has GM-only text you can’t see, so you can’t edit it.' });
		const readable = visibleEntries(data, viewer, campaign);
		// links that were already there stay, even to entries this viewer can't open
		const kept = new Set(refIds(dir.landing, true));
		const r = saveLanding(
			dir.id,
			viewer.id,
			String((await request.formData()).get('landing') ?? ''),
			(id) => kept.has(id) || readable.some((e) => e.id === id),
			readable.map((e) => ({ id: e.id, name: e.name, slug: e.slug }))
		);
		if (r !== true) return fail(400, { error: r.error });
		return { saved: 'Landing page saved.' };
	},
	archive: async ({ params, locals, request }: Ev) => {
		const { data, dir, viewer } = context(params, locals.viewer, 'manage');
		const archive = (await request.formData()).get('restore') !== 'true';
		const r = setArchived(dir.id, viewer.id, archive, data);
		if (typeof r === 'object') return fail(400, { error: r.error });
		return { saved: archive ? 'Archived. Only members with View GM-only Content still see it and what is inside.' : 'Restored.' };
	},
	delete: async ({ params, locals }: Ev) => {
		const { data, campaign, dir } = context(params, locals.viewer, 'manage');
		const r = deleteDirectory(data, dir.id);
		if (r !== true) return fail(400, { error: r.error });
		redirect(303, `/c/${campaign.slug}/configuration/structure/directories`);
	},

	/** Allow, Inherit or Deny for one role or member. */
	override: async (event: RequestEvent<{ campaign: string; dirId: string }>) => {
		const { dir, viewer } = context(event.params, event.locals.viewer, 'permit');
		const form = await event.request.formData();
		const type = form.get('type') === 'member' ? ('member' as const) : ('role' as const);
		const id = String(form.get('id') ?? '');
		const pick = (v: string) => (form.get('clear') !== null ? [] : DIRECTORY_PERMISSIONS.filter((p) => form.get(`p-${p.id}`) === v).map((p) => p.id));
		return permissionChange(event, dir, viewer, (d, actor) => setOverride(d, actor, dir.id, { type, id }, pick('allow'), pick('deny')), (d) => {
			const user = type === 'member' ? d.users.find((u) => u.id === id) : undefined;
			const name = user ? user.name || user.handle : d.roles.find((r) => r.id === id)?.name;
			const says = [...pick('allow').map((p) => `allow ${permissionLabel(p)}`), ...pick('deny').map((p) => `deny ${permissionLabel(p)}`)];
			return { message: `Saved ${name ? `${name}’s` : 'the'} permissions here.`, detail: `${name}: ${says.join(', ') || 'inherit everything'}`, target: user };
		});
	},
	customize: async (event: RequestEvent<{ campaign: string; dirId: string }>) => {
		const { dir, viewer } = context(event.params, event.locals.viewer, 'permit');
		return permissionChange(event, dir, viewer, (d, actor) => customizeDirectory(d, actor, dir.id), () => ({ message: 'This directory now has its own permissions. It started with a copy of its parent’s, so nothing has changed for anyone yet.', detail: 'customized' }));
	},
	resync: async (event: RequestEvent<{ campaign: string; dirId: string }>) => {
		const { dir, viewer } = context(event.params, event.locals.viewer, 'permit');
		return permissionChange(event, dir, viewer, (d, actor) => resyncDirectory(d, actor, dir.id), () => ({ message: 'Synced with its parent again. Its own permissions were removed.', detail: 'synced with parent' }));
	},
	/** Close the directory to members without a role that reads GM-only content. */
	privatize: async (event: RequestEvent<{ campaign: string; dirId: string }>) => {
		const { campaign, dir, viewer } = context(event.params, event.locals.viewer, 'manage');
		if (!may(viewer, campaign, 'view_hidden', dir.id)) error(404, 'Not found');
		return permissionChange(
			event,
			dir,
			viewer,
			(d) => {
				const x = d.directories.find((y) => y.id === dir.id)!;
				x.permissions = { synced: false, overrides: privateOverrides(d, effectiveOverrides(x, directoriesById(d))) };
				return { directory: x };
			},
			() => ({ message: 'Private now: only roles that can read GM-only content here still see it.', detail: 'made private' })
		);
	}
};

function permissionChange(event: RequestEvent, dir: Directory, viewer: User, change: (d: LedgerData, actor: User) => { directory: Directory } | { error: string }, done: (d: LedgerData) => { message: string; detail: string; target?: User }) {
	const r = mutate((d) => {
		const actor = d.users.find((u) => u.id === viewer.id)!;
		const x = change(d, actor);
		if ('error' in x) return x;
		const { message, detail, target } = done(d);
		audit(d, { actor, action: 'directory.permissions-changed', target, targetName: target ? target.name || target.handle : dir.name, detail: `${dir.name}: ${detail}`, ip: clientIp(event) });
		return { message };
	});
	return 'error' in r ? fail(400, { permissionsError: r.error }) : { permissionsSaved: r.message };
}
