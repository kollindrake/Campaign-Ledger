import { json } from '@sveltejs/kit';
import { cleanGroups } from '#lib/server/maps';
import { mutate } from '#lib/server/store';
import { body, gmContext } from '../guard';

/** Replace the campaign's tile groups. Tiles in a removed group become ungrouped. */
export const PUT = async ({ params, locals, request }) => {
	const { campaign } = gmContext(params.campaign, locals.viewer);
	const res = cleanGroups(campaign, (await body(request)).groups);
	if (!res.ok) return json({ message: res.message }, { status: 400 });
	const groups = res.value;
	const keep = new Set(groups.map((g) => g.id));
	mutate((d) => {
		d.tileGroups = [...d.tileGroups.filter((g) => g.campaignId !== campaign.id), ...groups];
		for (const t of d.customTiles) {
			if (t.campaignId !== campaign.id || !t.groupId) continue;
			const g = groups.find((x) => x.id === t.groupId);
			if (!keep.has(t.groupId) || g?.layer !== t.layer) t.groupId = null;
		}
	});
	return json({ groups });
};
