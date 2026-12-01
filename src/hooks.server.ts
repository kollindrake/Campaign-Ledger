import type { Handle, ServerInit } from '@sveltejs/kit/hooks';
import { db, flushWrites, initStore } from '#lib/server/store';
import { DEFAULT_VIEWER, VIEWER_COOKIE } from '#lib/server/viewer';
import { realRoleIn } from '#lib/server/access';
import { readMode, withPlayerPreview } from '#lib/server/view-mode';
import { autoAdvanceTick } from '#lib/server/calendars';
import { startWebhookWorker } from '#lib/server/webhooks';

// Load the ledger (from PostgreSQL when DATABASE_URL is set) before the
// first request. Background work that must survive restarts starts after
// that: queued webhook deliveries are stored in the ledger and resumed here,
// and calendars set to advance on their own catch up on missed days (checked
// at most once a minute, on requests).
export const init: ServerInit = async () => {
	await initStore();
	startWebhookWorker();
};

// Demo sign-in: the viewer is chosen with the "Viewing as" switcher and kept in
// a cookie. Real authentication replaces this hook later; everything
// downstream only reads locals.viewer.
export const handle: Handle = async ({ event, resolve }) => {
	autoAdvanceTick();
	const data = db();
	const id = event.cookies.get(VIEWER_COOKIE) ?? DEFAULT_VIEWER;
	event.locals.viewer = data.users.find((u) => u.id === id) ?? data.users.find((u) => u.id === DEFAULT_VIEWER)!;
	// Player preview: GMs who switched a campaign to "Player preview" are
	// treated as players there for this whole request (see #lib/server/view-mode).
	const asPlayer = data.campaigns
		.filter((c) => readMode(event.cookies, c.id) === 'player' && realRoleIn(c, event.locals.viewer) === 'gm')
		.map((c) => c.id);
	const response = await (asPlayer.length ? withPlayerPreview(asPlayer, () => resolve(event)) : resolve(event));
	// Nothing is reported as saved until PostgreSQL has committed it.
	try {
		await flushWrites();
	} catch {
		return new Response('The ledger could not save your change. Please try again shortly.', { status: 503, headers: { 'retry-after': '10' } });
	}
	return response;
};
