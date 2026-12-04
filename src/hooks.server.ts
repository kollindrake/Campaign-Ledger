import { redirect } from '@sveltejs/kit';
import type { Handle, ServerInit } from '@sveltejs/kit/hooks';
import { db, flushWrites, initStore } from '#lib/server/store';
import { realRoleIn } from '#lib/server/access';
import { readMode, withPlayerPreview } from '#lib/server/view-mode';
import { autoAdvanceTick } from '#lib/server/calendars';
import { startWebhookWorker } from '#lib/server/webhooks';
import { ANONYMOUS, gameMasterExists } from '#lib/server/auth/accounts';
import { gmSetupEnabled, usesLegacySetupVar } from '#lib/server/auth/config';
import { clearSessionCookie, resolveSession, SESSION_COOKIE } from '#lib/server/auth/sessions';
import { mfaEnabled } from '#lib/server/auth/mfa';
import { mfaRequiredFor } from '#lib/server/auth/policy';
import { legacyConfigPath } from '#lib/config-nav';
import { campaignBase } from '#lib/server/instance';

// Load the ledger (from PostgreSQL when DATABASE_URL is set) before the
// first request. Background work that must survive restarts starts after
// that: queued webhook deliveries are stored in the ledger and resumed here,
// and calendars set to advance on their own catch up on missed days (checked
// at most once a minute, on requests).
export const init: ServerInit = async () => {
	await initStore();
	startWebhookWorker();
	const data = db();
	if (usesLegacySetupVar()) console.warn('[auth] ADMIN_SETUP_ENABLED is now called GM_SETUP_ENABLED. The old name still works; please rename it.');
	if (gmSetupEnabled() && gameMasterExists(data))
		console.warn('[auth] GM_SETUP_ENABLED is true but a Game Master account already exists. Set it to false; Game Master setup stays closed.');
	if (!gmSetupEnabled() && !gameMasterExists(data))
		console.warn('[auth] No Game Master account yet. Set GM_SETUP_ENABLED=true and open /setup to create one.');
};

// Pages anyone may open without signing in. Everything else needs a session.
const PUBLIC = [/^\/login\/?$/, /^\/login\/mfa\/?$/, /^\/logout\/?$/, /^\/setup\/?$/, /^\/invite\/[^/]+\/?$/, /^\/healthz\/?$/, /^\/favicon\.(ico|svg|png)$/, /^\/robots\.txt$/];

// What an account that must still set up two-factor may open.
const ENROLL_OK = [/^\/account\/two-factor\/?$/, /^\/logout\/?$/, /^\/avatars\//, /^\/healthz\/?$/, /^\/favicon\.(ico|svg|png)$/, /^\/robots\.txt$/];

// Authentication: a server-side session from the ledger_session cookie (see
// #lib/server/auth/sessions). Everything downstream reads locals.viewer (an
// account, or a member of nothing when signed out) and locals.user (the
// signed-in account or null). Signed-out visitors are sent to /login, or get
// 401 from non-page requests.
export const handle: Handle = async ({ event, resolve }) => {
	autoAdvanceTick();
	const data = db();
	const token = event.cookies.get(SESSION_COOKIE);
	const signedIn = resolveSession(token);
	if (token && !signedIn) clearSessionCookie(event.cookies, event.url);
	event.locals.user = signedIn?.user ?? null;
	event.locals.viewer = signedIn?.user ?? ANONYMOUS;
	event.locals.sessionId = signedIn?.session.id ?? null;
	// the old demo "Viewing as" cookie means nothing now
	if (event.cookies.get('ledger_viewer')) event.cookies.delete('ledger_viewer', { path: '/' });

	const path = event.url.pathname;
	// Old settings addresses (bookmarks, links in notes) open the same page in
	// the Configuration workspace. Reads only; the old form posts are gone.
	if (event.request.method === 'GET' || event.request.method === 'HEAD') {
		const home = path.startsWith('/admin/') ? campaignBase(data) : '/';
		const moved = legacyConfigPath(path, home === '/' ? null : home);
		if (moved) redirect(308, moved + event.url.search);
	}
	if (!signedIn && !PUBLIC.some((re) => re.test(path))) {
		const wantsPage = event.request.method === 'GET' && (event.request.headers.get('accept') ?? '').includes('text/html');
		if (wantsPage || path === '/') {
			const next = path === '/' ? '' : `?next=${encodeURIComponent(path + event.url.search)}`;
			redirect(303, `/login${next}`);
		}
		return new Response('Sign in required', { status: 401, headers: { 'content-type': 'text/plain', 'cache-control': 'no-store' } });
	}

	// Two-factor required for this role but not set up yet: nothing opens
	// except the setup page (and signing out) until it is.
	if (signedIn && mfaRequiredFor(data, signedIn.user) && !mfaEnabled(data, signedIn.user.id) && !ENROLL_OK.some((re) => re.test(path))) {
		const wantsPage = event.request.method === 'GET' && (event.isDataRequest || (event.request.headers.get('accept') ?? '').includes('text/html'));
		if (wantsPage) redirect(303, `/account/two-factor${path === '/' ? '' : `?next=${encodeURIComponent(path + event.url.search)}`}`);
		return new Response('Two-factor sign-in must be set up first', { status: 403, headers: { 'content-type': 'text/plain', 'cache-control': 'no-store' } });
	}

	// Player preview: GMs who switched a campaign to "Player preview" are
	// treated as players there for this whole request (see #lib/server/view-mode).
	const viewer = event.locals.viewer;
	const asPlayer = signedIn ? data.campaigns.filter((c) => readMode(event.cookies, c.id) === 'player' && realRoleIn(c, viewer) === 'gm').map((c) => c.id) : [];
	const response = await (asPlayer.length ? withPlayerPreview(asPlayer, () => resolve(event)) : resolve(event));
	// Nothing is reported as saved until PostgreSQL has committed it.
	try {
		await flushWrites();
	} catch {
		return new Response('The ledger could not save your change. Please try again shortly.', { status: 503, headers: { 'retry-after': '10' } });
	}
	return response;
};
