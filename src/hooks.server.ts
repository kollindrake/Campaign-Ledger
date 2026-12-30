import { redirect } from '@sveltejs/kit';
import type { Handle, ServerInit } from '@sveltejs/kit/hooks';
import { db, flushWrites, initStore } from '#lib/server/store';
import { isStaff } from '#lib/server/access';
import { readMode, withPlayerPreview } from '#lib/server/view-mode';
import { autoAdvanceTick } from '#lib/server/calendars';
import { startWebhookWorker } from '#lib/server/webhooks';
import { ANONYMOUS, ownerExists } from '#lib/server/auth/accounts';
import { gmSetupEnabled } from '#lib/server/auth/config';
import { setupCode } from '#lib/server/auth/setup-code';
import { compressSetting, databaseSource, isProduction, setupVarName, validateEnv } from '#lib/server/env';
import { compressResponse } from '#lib/server/compress';
import { clearSessionCookie, resolveSession, SESSION_COOKIE } from '#lib/server/auth/sessions';
import { mfaEnabled } from '#lib/server/auth/mfa';
import { mfaRequiredFor } from '#lib/server/auth/policy';
import { legacyConfigPath } from '#lib/config-nav';
import { campaignBase } from '#lib/server/instance';
import { icons as lucideIcons } from 'lucide';
import { registerAllIcons } from '#lib/icons/registry';

// Every Lucide icon is available to server rendering (directory icons can be any of them).
registerAllIcons(lucideIcons);

// Start-up, before the first request (adapter-node listens only after this
// resolves): check the configuration, then initStore() runs the database
// sequence (connect with backoff, writer lock, migrations, schema check,
// encryption key check, load). Background work that must survive restarts
// starts after that: queued webhook deliveries are stored in the ledger and
// resumed here, and calendars set to advance on their own catch up on missed
// days (checked at most once a minute, on requests). Any failure stops the
// process with a message, rather than serving half-ready.
export const init: ServerInit = async () => {
	const env = validateEnv();
	for (const w of env.warnings) console.warn(`[config] ${w}`);
	if (env.errors.length) {
		for (const e of env.errors) console.error(`[config] ${e}`);
		throw new Error(`Campaign Ledger can't start: ${env.errors.length} configuration problem(s), listed above.`);
	}
	const source = databaseSource();
	console.log(`[startup] ${isProduction() ? 'production' : 'development'} mode; storage: ${source ? `PostgreSQL (from ${source.from})` : 'JSON file (development only)'}`);
	await initStore();
	startWebhookWorker();
	const data = db();
	const setupVar = setupVarName();
	if (gmSetupEnabled() && ownerExists(data)) console.log(`[auth] The Master User exists, so setup is closed (you may set ${setupVar} to false).`);
	else if (gmSetupEnabled()) {
		const code = setupCode();
		console.log(
			[
				'[setup] ============================================================',
				'[setup] No Master User yet. Open /setup in the browser and enter',
				`[setup] this one-time setup code:  ${code}`,
				'[setup] It changes on every restart and stops working once the Master User exists.',
				'[setup] ============================================================'
			].join('\n')
		);
	} else if (!ownerExists(data)) console.warn('[auth] No Master User yet. Set INITIAL_SETUP_ENABLED=true, restart, and open /setup to create one.');
	console.log('[startup] ready');
};

// The public site (see #lib/server/public-site): the front page, published
// entries by address, by kind and by search, and the images, video and audio those pages show.
const PUBLIC_SITE = [/^\/$/, /^\/e\/[^/]+\/?$/, /^\/k\/[a-z]+\/?$/, /^\/search\/?$/, /^\/media\/[a-f0-9]{16,64}\.(ico|png|jpe?g|webp|gif|mp4|webm|mp3|m4a|weba|ogg|wav|flac)$/];

// Pages anyone may open without signing in. Everything else needs a session.
const PUBLIC = [/^\/login\/?$/, /^\/login\/mfa\/?$/, /^\/login\/art\/[a-f0-9]{16,64}\.(png|jpe?g|webp|gif)$/, /^\/logout\/?$/, /^\/setup\/?$/, /^\/invite\/[^/]+\/?$/, /^\/healthz\/?$/, /^\/api\/(health|ready)\/?$/, /^\/(favicon\.(ico|svg|png)|apple-touch-icon\.png)$/, /^\/site-icon\/[a-f0-9]{16,64}\.(ico|png|jpe?g|webp|gif)$/, /^\/robots\.txt$/, ...PUBLIC_SITE];

// What an account that must still set up two-factor may open.
const ENROLL_OK = [/^\/account\/two-factor\/?$/, /^\/logout\/?$/, /^\/avatars\//, /^\/healthz\/?$/, /^\/api\/(health|ready)\/?$/, /^\/(favicon\.(ico|svg|png)|apple-touch-icon\.png)$/, /^\/site-icon\/[a-f0-9]{16,64}\.(ico|png|jpe?g|webp|gif)$/, /^\/robots\.txt$/];

// Authentication: a server-side session from the ledger_session cookie (see
// #lib/server/auth/sessions). Everything downstream reads locals.viewer (an
// account, or a member of nothing when signed out) and locals.user (the
// signed-in account or null). Signed-out visitors are sent to /login, or get
// 401 from non-page requests.
const PROBES = /^\/(api\/(health|ready)|healthz)\/?$/;

const COMPRESS = compressSetting();

// Every response the app renders goes out gzipped when the browser accepts it (see #lib/server/compress).
export const handle: Handle = async (input) => {
	const response = await handleRequest(input);
	return COMPRESS ? compressResponse(input.event.request, response) : response;
};

const handleRequest: Handle = async ({ event, resolve }) => {
	// Health probes touch no session, ledger data or background work.
	if (PROBES.test(event.url.pathname)) return resolve(event);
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
	// the Campaign Settings workspace. Reads only; the old form posts are gone.
	if (event.request.method === 'GET' || event.request.method === 'HEAD') {
		const home = path.startsWith('/admin/') ? campaignBase(data) : '/';
		const moved = legacyConfigPath(path, home === '/' ? null : home);
		if (moved) redirect(308, moved + event.url.search);
	}
	if (!signedIn && !PUBLIC.some((re) => re.test(path))) {
		const wantsPage = event.request.method === 'GET' && (event.request.headers.get('accept') ?? '').includes('text/html');
		if (wantsPage) redirect(303, `/login?next=${encodeURIComponent(path + event.url.search)}`);
		return new Response('Sign in required', { status: 401, headers: { 'content-type': 'text/plain', 'cache-control': 'no-store' } });
	}

	// Two-factor required for this role but not set up yet: nothing opens
	// except the setup page (and signing out) until it is.
	if (signedIn && mfaRequiredFor(data, signedIn.user) && !mfaEnabled(data, signedIn.user.id) && ![...ENROLL_OK, ...PUBLIC_SITE].some((re) => re.test(path))) {
		const wantsPage = event.request.method === 'GET' && (event.isDataRequest || (event.request.headers.get('accept') ?? '').includes('text/html'));
		if (wantsPage) redirect(303, `/account/two-factor?next=${encodeURIComponent(path + event.url.search)}`);
		return new Response('Two-factor sign-in must be set up first', { status: 403, headers: { 'content-type': 'text/plain', 'cache-control': 'no-store' } });
	}

	// Player preview: staff who switched a campaign to "Player preview" are
	// treated as members with no roles for this whole request (see #lib/server/view-mode).
	const viewer = event.locals.viewer;
	const asPlayer = signedIn ? data.campaigns.filter((c) => readMode(event.cookies, c.id) === 'player' && isStaff(data, viewer)).map((c) => c.id) : [];
	const response = await (asPlayer.length ? withPlayerPreview(asPlayer, () => resolve(event)) : resolve(event));
	// A signed-in page is never kept by the browser: Back after signing out asks the server again.
	if (signedIn && !response.headers.has('cache-control') && response.headers.get('content-type')?.startsWith('text/html')) response.headers.set('cache-control', 'private, no-store');
	// Nothing is reported as saved until PostgreSQL has committed it.
	try {
		await flushWrites();
	} catch {
		return new Response('The ledger could not save your change. Please try again shortly.', { status: 503, headers: { 'retry-after': '10' } });
	}
	return response;
};
