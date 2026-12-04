import { error, fail } from '@sveltejs/kit';
import { KINDS } from '#lib/nav';
import { configContext } from '#lib/server/context';
import {
	attempt,
	DEFAULT_TEMPLATE,
	deleteWebhook,
	deliveryHistory,
	MAX_ATTEMPTS,
	publicHook,
	readWebhookForm,
	retry,
	rotateSecret,
	saveWebhook,
	sendTest,
	WEBHOOK_EVENTS
} from '#lib/server/webhooks';

// Webhooks are campaign configuration: GM only, and a non-GM gets the same
// 404 as a missing campaign. Secrets are shown once, right after they're made.
function gmContext(slug: string, viewer: App.Locals['viewer']) {
	// Game Masters only (not Assistant Game Masters): see configContext
	const ctx = configContext(slug, viewer);
	return ctx;
}

export const load = ({ params, locals }) => {
	const { data, campaign } = gmContext(params.campaign, locals.viewer);
	const hooks = data.webhooks.filter((h) => h.campaignId === campaign.id).map(publicHook);
	return {
		hooks,
		deliveries: deliveryHistory(data, campaign.id).map((x) => ({ ...x, hook: hooks.find((h) => h.id === x.webhookId)?.name ?? 'Deleted webhook' })),
		events: WEBHOOK_EVENTS.map((e) => ({ id: e.id, label: e.label })),
		kinds: Object.entries(KINDS).map(([id, k]) => ({ id, label: k.label })),
		defaultTemplate: DEFAULT_TEMPLATE,
		maxAttempts: MAX_ATTEMPTS
	};
};

const idOf = async (request: Request) => {
	const form = await request.formData();
	return { form, id: String(form.get('id') ?? '') };
};

export const actions = {
	save: async ({ params, locals, request }) => {
		const { campaign } = gmContext(params.campaign, locals.viewer);
		const { form, id } = await idOf(request);
		const input = readWebhookForm(form);
		if ('error' in input) return fail(400, { error: input.error, editing: id || 'new' });
		const r = saveWebhook(campaign.id, id || null, input);
		if (!r) return fail(404, { error: 'That webhook no longer exists.', editing: id });
		return { saved: r.id, secret: r.secret };
	},
	toggle: async ({ params, locals, request }) => {
		const { data, campaign } = gmContext(params.campaign, locals.viewer);
		const { id } = await idOf(request);
		const h = data.webhooks.find((x) => x.id === id && x.campaignId === campaign.id);
		if (!h) return fail(404, { error: 'That webhook no longer exists.' });
		saveWebhook(campaign.id, id, { ...h, enabled: !h.enabled });
		return { toggled: id };
	},
	test: async ({ params, locals, request }) => {
		const { data, campaign, viewer } = gmContext(params.campaign, locals.viewer);
		const { id } = await idOf(request);
		if (!data.webhooks.some((x) => x.id === id && x.campaignId === campaign.id)) return fail(404, { error: 'That webhook no longer exists.' });
		const d = await sendTest(id, viewer.id);
		const last = d?.attempts.at(-1);
		return { tested: id, testOk: d?.state === 'success', testResult: last ? (last.status ? `HTTP ${last.status}` : (last.error ?? 'No response')) : 'Not sent' };
	},
	rotate: async ({ params, locals, request }) => {
		const { campaign } = gmContext(params.campaign, locals.viewer);
		const { id } = await idOf(request);
		const secret = rotateSecret(campaign.id, id);
		if (!secret) return fail(404, { error: 'That webhook no longer exists.' });
		return { saved: id, secret };
	},
	delete: async ({ params, locals, request }) => {
		const { campaign } = gmContext(params.campaign, locals.viewer);
		const { id } = await idOf(request);
		return deleteWebhook(campaign.id, id) ? { deleted: id } : fail(404, { error: 'That webhook no longer exists.' });
	},
	retry: async ({ params, locals, request }) => {
		const { data, campaign } = gmContext(params.campaign, locals.viewer);
		const { id } = await idOf(request);
		if (!data.webhookDeliveries.some((x) => x.id === id && x.campaignId === campaign.id)) return fail(404, { error: 'That delivery is gone.' });
		if (!retry(id)) return fail(400, { error: 'That delivery already succeeded.' });
		await attempt(id);
		return { retried: id };
	}
};
