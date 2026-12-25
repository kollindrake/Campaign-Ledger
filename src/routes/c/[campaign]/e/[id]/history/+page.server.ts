import { error, fail, redirect } from '@sveltejs/kit';
import { inScope, mayEdit, seesHidden } from '#lib/server/access';
import { campaignContext } from '#lib/server/context';
import { restoreRevision } from '#lib/server/entries';
import { diffLines, revisionsOf, versionText } from '#lib/server/revisions';
import { renderDoc } from '#lib/server/views';
import { timeAgo } from '#lib/time';
import { avatarFor } from '#lib/server/avatars';
import { canonicalEntryUrl, entryByKey, entryHref } from '#lib/server/identifiers';

// A page's history: Edit Entries and View GM-only Content, because versions include GM secrets.
function context(params: { campaign: string; id: string }, viewer: App.Locals['viewer']) {
	const c = campaignContext(params.campaign, viewer);
	const found = entryByKey(c.data, c.campaign, params.id);
	const entry = found && inScope(found, c.campaign) && !found.deletedAt ? found : undefined;
	if (!entry || !mayEdit(c.viewer, c.campaign, entry) || !seesHidden(c.viewer, c.campaign, entry)) error(404, 'Not found');
	return { ...c, entry };
}

export const load = ({ params, locals, url }) => {
	const { data, campaign, viewer, entry } = context(params, locals.viewer);
	const moved = canonicalEntryUrl(url, params.id, entry);
	if (moved) redirect(308, moved);
	const list = revisionsOf(data, entry.id);
	const nameOf = (id: string) => data.users.find((u) => u.id === id)?.name ?? 'Someone';
	const now = Date.now();
	const wanted = Number(url.searchParams.get('v'));
	// by default compare the version before the current text
	const sel = list.find((r) => r.number === wanted) ?? list[1] ?? list[0] ?? null;
	const current = versionText(entry);
	return {
		entry: { id: entry.id, slug: entry.slug, name: entry.name },
		versions: list.map((r, i) => ({
			id: r.id,
			number: r.number,
			when: timeAgo(r.createdAt, now),
			at: r.createdAt,
			by: nameOf(r.createdBy),
			avatar: avatarFor(data, r.createdBy, nameOf(r.createdBy)),
			current: i === 0 && versionText(r) === current,
			restoredFrom: r.restoredFrom ?? null
		})),
		selected: sel
			? {
					id: sel.id,
					number: sel.number,
					name: sel.name,
					summary: sel.summary,
					body: renderDoc(data, viewer, campaign, sel.body, true),
					diff: diffLines(versionText(sel), current),
					isCurrent: versionText(sel) === current
				}
			: null
	};
};

export const actions = {
	restore: async ({ params, locals, request }) => {
		const { campaign, viewer, entry } = context(params, locals.viewer);
		const id = String((await request.formData()).get('revision') ?? '');
		const r = restoreRevision(campaign, viewer, entry.id, id);
		if (!r) return fail(404);
		redirect(303, `${entryHref(campaign, entry)}?restored=1`);
	}
};
