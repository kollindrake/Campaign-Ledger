import { fail } from '@sveltejs/kit';
import { COVER_PRESETS } from '#lib/covers';
import { NAV_GROUPS } from '#lib/nav';
import { configContext } from '#lib/server/context';
import { canView, inScope } from '#lib/server/access';
import { mutate } from '#lib/server/store';
import type { LayoutId, NavGroupId } from '#lib/types';

// Campaign Details, Dashboard and Navigation (Campaign Settings → General and
// Appearance). One load and one save action shared by the three tabs; the
// form's hidden "part" says which fields it carries, and only those are
// read and changed. A form without "part" (older clients) carries them all.
//
// Campaign Details is text only (name, tagline, introduction). The cover image
// is saved from Appearance → Theme (saveCover below) and the accent colour is
// the theme's Accent colour (see effectiveAccent in #lib/theme), so saving
// Campaign Details never changes how the campaign looks.

export type SettingsPart = 'campaign' | 'dashboard' | 'navigation';

export const NAME_MAX = 120;
export const TAGLINE_MAX = 200;
export const INTRO_MAX = 4000;
const PARTS: SettingsPart[] = ['campaign', 'dashboard', 'navigation'];

/** The navigation groups a GM can switch on. Campaign Settings is no longer a sidebar group (it has its own entry). */
const SIDEBAR_GROUPS = NAV_GROUPS.filter((g) => g.id !== 'config');

function gmOnly(slug: string, viewer: App.Locals['viewer']) {
	// needs Manage Campaign: see configContext
	const ctx = configContext(slug, viewer);
	return ctx;
}

export const load = ({ params, locals }: { params: { campaign: string }; locals: App.Locals }) => {
	const { campaign, data, viewer } = gmOnly(params.campaign, locals.viewer);
	return {
		settings: {
			name: campaign.name,
			tagline: campaign.tagline,
			intro: campaign.intro,
			sections: campaign.sections,
			navGroups: campaign.navGroups,
			layout: campaign.layout,
			calendarIds: campaign.calendarIds ?? null
		},
		limits: { name: NAME_MAX, tagline: TAGLINE_MAX, intro: INTRO_MAX },
		// for the dashboard preview beside the form (the cover itself is set in Appearance → Theme)
		preview: { cover: campaign.cover, coverPreset: campaign.coverPreset, coverLabel: COVER_PRESETS[campaign.coverPreset]?.label ?? 'Cover' },
		calendars: data.entries.filter((e) => inScope(e, campaign) && e.kind === 'calendar' && canView(viewer, campaign, e)).map((e) => ({ id: e.id, name: e.name })),
		groups: SIDEBAR_GROUPS.map((g) => ({ id: g.id, label: g.label }))
	};
};

export const actions = {
	save: async ({ params, locals, request }: { params: { campaign: string }; locals: App.Locals; request: Request }) => {
		const { campaign, viewer } = gmOnly(params.campaign, locals.viewer);
		const form = await request.formData();
		const partField = String(form.get('part') ?? '');
		const parts = new Set<SettingsPart>(PARTS.includes(partField as SettingsPart) ? [partField as SettingsPart] : PARTS);

		let campaignFields: { name: string; tagline: string; intro: string } | null = null;
		if (parts.has('campaign')) {
			// Accent and cover fields that an older form may still post are ignored on purpose.
			const name = String(form.get('name') ?? campaign.name).trim().replace(/\s+/g, ' ');
			if (!name) return fail(400, { message: 'Give the campaign a name.', field: 'name' });
			if (name.length > NAME_MAX) return fail(400, { message: `Keep the campaign name under ${NAME_MAX} characters.`, field: 'name' });
			const tagline = String(form.get('tagline') ?? campaign.tagline).trim().replace(/\s+/g, ' ').slice(0, TAGLINE_MAX);
			const intro = String(form.get('intro') ?? campaign.intro).trim().slice(0, INTRO_MAX);
			campaignFields = { name, tagline, intro };
		}
		let layout: LayoutId | null = null;
		if (parts.has('dashboard')) {
			layout = String(form.get('layout')) as LayoutId;
			if (!['explore', 'session', 'directory', 'world'].includes(layout)) return fail(400, { message: 'Unknown layout.' });
		}
		const groups = parts.has('navigation') ? (form.getAll('nav').map(String).filter((g) => SIDEBAR_GROUPS.some((n) => n.id === g)) as NavGroupId[]) : null;

		mutate((d) => {
			const c = d.campaigns.find((x) => x.id === campaign.id)!;
			if (campaignFields) {
				const { name, tagline, intro } = campaignFields;
				// the campaign and its knowledge base are one thing: keep the world's name in step
				const w = d.worlds.find((x) => x.id === c.worldId);
				if (w && (w.name !== name || w.summary !== tagline)) Object.assign(w, { name, summary: tagline, updatedAt: new Date().toISOString() });
				Object.assign(c, { name, tagline, intro });
			}
			if (groups) {
				// keep the retired 'config' group if it was stored, so the record round-trips unchanged
				c.navGroups = c.navGroups.includes('config') ? [...groups, 'config'] : groups;
			}
			if (layout) {
				c.layout = layout;
				// a calendar this viewer can't open isn't in the form: it stays as it was
				const calendar = (id: string) => d.entries.find((e) => e.id === id && inScope(e, c) && e.kind === 'calendar');
				const readable = (id: string) => canView(viewer, c, calendar(id)!);
				const cals = [...form.getAll('calendar').map(String).filter((id) => calendar(id) && readable(id)), ...(c.calendarIds ?? []).filter((id) => calendar(id) && !readable(id))];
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
			}
		});
		return { saved: true, moved: form.get('move') ? String(form.get('move')) : null };
	}
};

/** The cover presets a GM can pick (Appearance → Theme → Branding). */
export function coverOptions() {
	return Object.entries(COVER_PRESETS).map(([key, v]) => ({ key, label: v.label, art: v.art }));
}

/** Save the campaign's cover image. Saved straight away: it is campaign artwork, not part of the theme draft. */
export function saveCover(campaignId: string, key: string): { error: string } | null {
	if (!(key in COVER_PRESETS)) return { error: 'Pick a cover image.' };
	mutate((d) => {
		const c = d.campaigns.find((x) => x.id === campaignId)!;
		c.coverPreset = key;
		c.cover = COVER_PRESETS[key].art;
	});
	return null;
}
