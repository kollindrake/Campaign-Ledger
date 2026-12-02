import { error, redirect } from '@sveltejs/kit';
import { realRoleIn } from '#lib/server/access';
import { db } from '#lib/server/store';
import { modeCookie } from '#lib/server/view-mode';
import { servedCampaign } from '#lib/server/instance';

// Switch view mode (Management, Presentation, Player preview) for one campaign.
// A form post, so it works without JavaScript and can't be triggered by a link.
export const POST = async ({ params, locals, request, cookies }) => {
	const campaign = servedCampaign(db(), params.campaign);
	const role = campaign && realRoleIn(campaign, locals.viewer);
	if (!campaign || !role) error(404, 'Not found');
	const form = await request.formData();
	const mode = String(form.get('mode'));
	if (!['manage', 'present', 'player'].includes(mode) || (mode === 'player' && role !== 'gm')) error(400, 'Unknown mode');
	const name = modeCookie(campaign.id);
	if (mode === 'manage') cookies.delete(name, { path: '/' });
	else cookies.set(name, mode, { path: '/', httpOnly: true, sameSite: 'lax', secure: false, maxAge: 60 * 60 * 24 * 30 });
	const back = String(form.get('back') ?? '');
	// Only same-campaign paths; anything else goes to the campaign home.
	const safe = back.startsWith(`/c/${campaign.slug}`) && !back.startsWith('//') && !/\/(settings|appearance|foundry)(\/|$)/.test(back) ? back : `/c/${campaign.slug}`;
	redirect(303, mode === 'manage' ? (back.startsWith(`/c/${campaign.slug}`) && !back.startsWith('//') ? back : `/c/${campaign.slug}`) : safe);
};
