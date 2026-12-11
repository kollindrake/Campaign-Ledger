import { error, fail, redirect } from '@sveltejs/kit';
import { COVER_PRESETS } from '#lib/covers';
import { NAV_GROUPS } from '#lib/nav';
import {
	activeInvitesForCampaign,
	createCampaignInvite,
	DEFAULT_INVITE_DURATION,
	INVITE_DURATION_OPTIONS,
	parseInviteDuration,
	promoteCampaignMember,
	recentInviteHistoryForCampaign,
	removeCampaignMember,
	revokeCampaignInvite,
	setSteppedDownNotice,
	stepDownCampaignGm,
	type InviteDurationId
} from '#lib/server/auth';
import { campaignContext } from '#lib/server/context';
import { mutate } from '#lib/server/store';
import type { LayoutId, NavGroupId } from '#lib/types';

function gmOnly(slug: string, viewer: App.Locals['viewer']) {
	const ctx = campaignContext(slug, viewer);
	if (ctx.role !== 'gm') error(404, 'Not found');
	return ctx;
}

export const load = ({ params, locals }) => {
	const { data, campaign } = gmOnly(params.campaign, locals.viewer);
	const nowMs = Date.now();
	const gmCount = campaign.members.filter((m) => m.role === 'gm').length;
	return {
		settings: {
			name: campaign.name,
			tagline: campaign.tagline,
			sections: campaign.sections,
			navGroups: campaign.navGroups,
			coverPreset: campaign.coverPreset,
			accent: campaign.accent,
			layout: campaign.layout
		},
		covers: Object.entries(COVER_PRESETS).map(([key, v]) => ({ key, label: v.label, art: v.art })),
		groups: NAV_GROUPS.map((g) => ({ id: g.id, label: g.label })),
		canStepDown: gmCount > 1,
		members: campaign.members
			.map((m) => {
				const u = data.users.find((x) => x.id === m.userId);
				return u ? { id: u.id, name: u.name, role: m.role } : null;
			})
			.filter((m): m is { id: string; name: string; role: 'gm' | 'player' } => Boolean(m)),
		invites: activeInvitesForCampaign(campaign.id, nowMs).map((inv) => ({
			token: inv.token,
			expiresAt: inv.expiresAt
		})),
		inviteDurations: INVITE_DURATION_OPTIONS.map(({ id, label }) => ({ id, label })),
		defaultInviteDuration: DEFAULT_INVITE_DURATION,
		inviteHistory: recentInviteHistoryForCampaign(campaign.id, 10, nowMs)
	};
};

export const actions = {
	save: async ({ params, locals, request }) => {
		const { campaign } = gmOnly(params.campaign, locals.viewer);
		const form = await request.formData();

		const hasName = form.has('name');
		const name = hasName ? String(form.get('name') ?? '').trim() : campaign.name;
		if (hasName && !name) return fail(400, { message: 'Campaign name cannot be empty.' });
		if (hasName && name.length > 80) return fail(400, { message: 'Campaign name must be 80 characters or fewer.' });

		const hasTagline = form.has('tagline');
		const tagline = hasTagline ? String(form.get('tagline') ?? '').trim() : campaign.tagline;
		if (hasTagline && tagline.length > 160) return fail(400, { message: 'Campaign tagline must be 160 characters or fewer.' });

		const accent = String(form.get('accent') ?? '');
		if (!/^#[0-9a-f]{6}$/i.test(accent)) return fail(400, { message: 'Accent must be a colour like #1f6a85.' });
		const cover = String(form.get('cover') ?? '');
		if (!(cover in COVER_PRESETS)) return fail(400, { message: 'Pick a cover image.' });
		const layout = String(form.get('layout')) as LayoutId;
		if (!['explore', 'session', 'directory'].includes(layout)) return fail(400, { message: 'Unknown layout.' });
		const groups = form.getAll('nav').map(String).filter((g) => NAV_GROUPS.some((n) => n.id === g)) as NavGroupId[];

		mutate((d) => {
			const c = d.campaigns.find((x) => x.id === campaign.id)!;
			c.name = name;
			c.tagline = tagline;
			c.accent = accent;
			c.coverPreset = cover;
			c.cover = COVER_PRESETS[cover].art;
			c.layout = layout;
			c.navGroups = groups;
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
	},

	invite: async ({ params, locals, request }) => {
		const { campaign, viewer } = gmOnly(params.campaign, locals.viewer);
		let duration: InviteDurationId = DEFAULT_INVITE_DURATION;
		if (request) {
			const form = await request.formData();
			if (form.has('expiresIn')) {
				const parsed = parseInviteDuration(String(form.get('expiresIn') ?? ''));
				if (!parsed) {
					return fail(400, { inviteError: 'Choose a valid invite expiration duration.' });
				}
				duration = parsed.id;
			}
		}
		const invite = createCampaignInvite(campaign.id, viewer.id, Date.now(), duration);
		return { inviteToken: invite.token };
	},

	revokeInvite: async ({ params, locals, request }) => {
		const { campaign } = gmOnly(params.campaign, locals.viewer);
		const form = await request.formData();
		const token = String(form.get('token') ?? '').trim();
		if (!revokeCampaignInvite(campaign.id, token)) {
			return fail(404, { inviteError: 'Invite link was not found or is no longer active.' });
		}
		return { inviteStatus: 'Invite link revoked.' };
	},

	promoteMember: async ({ params, locals, request }) => {
		const { campaign } = gmOnly(params.campaign, locals.viewer);
		const form = await request.formData();
		const userId = String(form.get('userId') ?? '').trim();
		const res = promoteCampaignMember(campaign.id, userId);
		if (!res.ok) {
			return fail(400, { memberError: res.message });
		}
		return { memberStatus: `Promoted ${res.memberName} to GM.` };
	},

	stepDown: async ({ params, locals, cookies }) => {
		const { campaign, viewer } = gmOnly(params.campaign, locals.viewer);
		const res = stepDownCampaignGm(campaign.id, viewer.id);
		if (!res.ok) {
			return fail(400, { memberError: res.message });
		}
		setSteppedDownNotice(cookies, campaign.name);
		redirect(303, `/c/${campaign.slug}`);
	},

	removeMember: async ({ params, locals, request }) => {
		const { campaign } = gmOnly(params.campaign, locals.viewer);
		const form = await request.formData();
		const userId = String(form.get('userId') ?? '').trim();
		const res = removeCampaignMember(campaign.id, userId);
		if (!res.ok) {
			return fail(400, { memberError: res.message });
		}
		return { memberStatus: `Removed ${res.memberName} from ${campaign.name}.` };
	}
};
