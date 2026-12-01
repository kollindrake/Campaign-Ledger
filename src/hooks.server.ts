import type { Handle } from '@sveltejs/kit/hooks';
import { db } from '#lib/server/store';
import { DEFAULT_VIEWER, VIEWER_COOKIE } from '#lib/server/viewer';
import { autoAdvanceTick } from '#lib/server/calendars';
import { startWebhookWorker } from '#lib/server/webhooks';

// Background work that must survive restarts: queued webhook deliveries are
// stored in the ledger and resumed here, and calendars set to advance on
// their own catch up on missed days (checked at most once a minute).
startWebhookWorker();

// Demo sign-in: the viewer is chosen with the "Viewing as" switcher and kept in
// a cookie. Real authentication replaces this hook later; everything
// downstream only reads locals.viewer.
export const handle: Handle = async ({ event, resolve }) => {
	autoAdvanceTick();
	const data = db();
	const id = event.cookies.get(VIEWER_COOKIE) ?? DEFAULT_VIEWER;
	event.locals.viewer = data.users.find((u) => u.id === id) ?? data.users.find((u) => u.id === DEFAULT_VIEWER)!;
	return resolve(event);
};
