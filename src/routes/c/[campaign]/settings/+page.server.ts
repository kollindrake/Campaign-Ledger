import { error, fail } from '@sveltejs/kit';
import { COVER_PRESETS } from '#lib/covers';
import { NAV_GROUPS } from '#lib/nav';
import { configContext } from '#lib/server/context';
import { inScope } from '#lib/server/access';
import { mutate } from '#lib/server/store';
import type { LayoutId, NavGroupId } from '#lib/types';

function gmOnly(slug: string, viewer: App.Locals['viewer']) {
	// Game Masters only (not Assistant Game Masters): see configContext
	const ctx = configContext(slug, viewer);
	return ctx;
}

export const load = ({ params, locals }) => {
	const { campaign, data } = gmOnly(params.campaign, locals.viewer);
	return {
		settings: {
			name: campaign.name,
			tagline: campaign.tagline,
			intro: campaign.intro,
			sections: campaign.sections,
			navGroups: campaign.navGroups,
			coverPreset: campaign.coverPreset,
			accent: campaign.accent,
			layout: campaign.layout,
			calendarIds: campaign.calendarIds ?? null
		},
		calendars: data.entries.filter((e) => inScope(e, campaign) && e.kind === 'calendar' && !e.deletedAt).map((e) => ({ id: e.id, name: e.name })),
		covers: Object.entries(COVER_PRESETS).map(([key, v]) => ({ key, label: v.label, art: v.art })),
		groups: NAV_GROUPS.map((g) => ({ id: g.id, label: g.label }))
	};
};

export const actions = {
	save: async ({ params, locals, request }) => {
		const { campaign } = gmOnly(params.campaign, locals.viewer);
		const form = await request.formData();
		const accent = String(form.get('accent') ?? '');
		if (!/^#[0-9a-f]{6}$/i.test(accent)) return fail(400, { message: 'Accent must be a colour like #1f6a85.' });
		const cover = String(form.get('cover') ?? '');
		if (!(cover in COVER_PRESETS)) return fail(400, { message: 'Pick a cover image.' });
		const layout = String(form.get('layout')) as LayoutId;
		if (!['explore', 'session', 'directory', 'world'].includes(layout)) return fail(400, { message: 'Unknown layout.' });
		const name = String(form.get('name') ?? campaign.name).trim().replace(/\s+/g, ' ');
		if (!name) return fail(400, { message: 'Give the campaign a name.' });
		if (name.length > 120) return fail(400, { message: 'Keep the campaign name under 120 characters.' });
		const tagline = String(form.get('tagline') ?? campaign.tagline).trim().replace(/\s+/g, ' ').slice(0, 200);
		const intro = String(form.get('intro') ?? campaign.intro).trim().slice(0, 4000);
		const groups = form.getAll('nav').map(String).filter((g) => NAV_GROUPS.some((n) => n.id === g)) as NavGroupId[];

		mutate((d) => {
			const c = d.campaigns.find((x) => x.id === campaign.id)!;
			// the campaign and its knowledge base are one thing: keep the world's name in step
			const w = d.worlds.find((x) => x.id === c.worldId);
			if (w && (w.name !== name || w.summary !== tagline)) Object.assign(w, { name, summary: tagline, updatedAt: new Date().toISOString() });
			Object.assign(c, { name, tagline, intro });
			c.accent = accent;
			c.coverPreset = cover;
			c.cover = COVER_PRESETS[cover].art;
			c.layout = layout;
			c.navGroups = groups;
			const cals = form.getAll('calendar').map(String).filter((id) => d.entries.some((e) => e.id === id && inScope(e, c) && e.kind === 'calendar'));
			if (cals.length) c.calendarIds = cals;
			else delete c.calendarIds;
			for (const s of c.sections) {
				s.enabled = form.get(`enabled:${s.id}`) === 'on';
				const t = String(form.get(`title:${s.id}`) ?? '').trim();
				if (t) s.title = t.slice(0, 60);
			}
			const move = String(form.get('move') ?? '');
			const [id, dir] = move.split(':');
			const i = c.sections.findIndex((s) => s.id === id);
			const j = dir === 'up' ? i - 1 : i + 1;
			if (i >= 0 && j >= 0 && j < c.sections.length) [c.sections[i], c.sections[j]] = [c.sections[j], c.sections[i]];
		});
		return { saved: true, moved: form.get('move') ? String(form.get('move')) : null };
	}
};
