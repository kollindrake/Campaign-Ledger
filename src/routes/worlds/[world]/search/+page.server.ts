import { KINDS } from '#lib/nav';
import { directoryRestricted } from '#lib/server/access';
import { directoryOptions } from '#lib/server/directories';
import { worldSearch } from '#lib/server/world-search';
import { worldCtx } from '#lib/server/world-views';
import { worldContext } from '#lib/server/worlds';
import type { EntryKind } from '#lib/types';

// Search the whole world: every page this reader may see.
export const load = ({ params, locals, url }) => {
	const { data, world, role, viewer, gm } = worldContext(params.world, locals.viewer);
	const ctx = worldCtx(data, viewer, world, role);
	const q = (url.searchParams.get('q') ?? '').slice(0, 200);
	const kindRaw = url.searchParams.get('kind') ?? '';
	const kind = kindRaw in KINDS ? (kindRaw as EntryKind) : null;
	const dirs = directoryOptions(data, world.id).filter((d) => !d.archived && (gm || !directoryRestricted(d.id)));
	const dirRaw = url.searchParams.get('dir') ?? '';
	const directoryId = dirs.some((d) => d.id === dirRaw) ? dirRaw : null;
	const campaigns = data.campaigns.filter((c) => c.worldId === world.id && (gm || c.members.some((m) => m.userId === viewer.id)));
	const scopeRaw = url.searchParams.get('scope') ?? '';
	const scope = scopeRaw === 'world' || campaigns.some((c) => c.id === scopeRaw) ? scopeRaw : null;
	const { hits, total } = worldSearch(ctx, q, { kind, directoryId, scope });
	return {
		q,
		filters: { kind, directoryId, scope },
		hits: hits.map(({ score: _s, ...h }) => h),
		total,
		kinds: Object.values(KINDS).map((k) => ({ value: k.kind, label: k.label })),
		directories: dirs.map((d) => ({ id: d.id, label: d.label })),
		campaigns: campaigns.map((c) => ({ id: c.id, name: c.name }))
	};
};
