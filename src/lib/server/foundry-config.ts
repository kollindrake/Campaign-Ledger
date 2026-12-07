import { error, fail } from '@sveltejs/kit';
import { configContext } from '#lib/server/context';
import { ACTOR_ID, hasMockWorld, MOCK_INVITATIONS, MOCK_NOTICE, MOCK_WORLD, mockGmRows } from '#lib/server/foundry-mock';

// Campaign Settings → Integrations → Foundry VTT and Players (shared by both tabs).
// GM: Foundry connection, player links, sync controls and invitations.
// SAMPLE ONLY: every action returns a canned result and saves nothing.
function gmOnly(slug: string, viewer: App.Locals['viewer']) {
	// Game Masters only (not Assistant Game Masters): see configContext
	const ctx = configContext(slug, viewer);
	return ctx;
}

export const load = ({ params, locals }: { params: { campaign: string }; locals: App.Locals }) => {
	const { data, campaign } = gmOnly(params.campaign, locals.viewer);
	const connected = hasMockWorld(campaign);
	const rows = connected ? mockGmRows(data, campaign) : [];
	const ago = (m: number) => new Date(Date.now() - m * 60_000).toISOString();
	return {
		mock: MOCK_NOTICE,
		connected,
		world: connected ? { ...MOCK_WORLD, lastSeenAt: ago(1), tokenHint: 'lgr_…9f2c' } : null,
		scheduler: connected
			? { intervalMinutes: 30, lastRunAt: ago(12), nextRunAt: new Date(Date.now() + 18 * 60_000).toISOString(), lastRunMs: 2400 }
			: null,
		rows,
		invitations: connected
			? MOCK_INVITATIONS.map((i) => ({ ...i, createdAt: ago(i.createdMin), expiresAt: i.expiresInDays ? new Date(Date.now() + i.expiresInDays * 864e5).toISOString() : null }))
			: []
	};
};

export const actions = {
	test: async ({ params, locals }: { params: { campaign: string }; locals: App.Locals }) => {
		gmOnly(params.campaign, locals.viewer);
		return { test: { ok: true, message: `Connected to "${MOCK_WORLD.worldTitle}" through the Ledger module in 1 client. Foundry ${MOCK_WORLD.foundryVersion}, ${MOCK_WORLD.systemId} ${MOCK_WORLD.systemVersion}. Read 5 actors in 0.4 s.` } };
	},
	sync: async ({ params, locals, request }: { params: { campaign: string }; locals: App.Locals; request: Request }) => {
		const { data, campaign } = gmOnly(params.campaign, locals.viewer);
		const who = String((await request.formData()).get('user') ?? '');
		const row = mockGmRows(data, campaign).find((r) => r.userId === who);
		const label = row ? `${row.character ?? row.player}` : 'all linked characters';
		return { synced: { user: who || null, message: `Sync queued for ${label}. It runs through the same job as the 30-minute schedule.` } };
	},
	invite: async ({ params, locals, request }: { params: { campaign: string }; locals: App.Locals; request: Request }) => {
		gmOnly(params.campaign, locals.viewer);
		const form = await request.formData();
		const actorId = String(form.get('actorId') ?? '').trim().replace(/^Actor\./, '');
		const note = String(form.get('note') ?? '').trim().slice(0, 80);
		if (!ACTOR_ID.test(actorId)) return fail(400, { inviteError: 'An Actor ID is exactly 16 letters and numbers.', actorId, note });
		return { invited: { code: 'GP-3HWD-P8', actorId, note } };
	},
	revoke: async ({ params, locals }: { params: { campaign: string }; locals: App.Locals }) => {
		gmOnly(params.campaign, locals.viewer);
		return { revoked: true };
	}
};
