import type { RequestEvent } from '@sveltejs/kit';

/** The client's address for rate limiting and the audit log (adapter-node honours ADDRESS_HEADER / XFF_DEPTH). */
export function clientIp(event: Pick<RequestEvent, 'getClientAddress'>): string {
	try {
		return event.getClientAddress() || 'unknown';
	} catch {
		return 'unknown';
	}
}

/** A same-site path to go to after signing in; anything else becomes `fallback`. */
export function safeNext(v: unknown, fallback = '/'): string {
	const s = String(v ?? '');
	if (!s.startsWith('/') || s.startsWith('//') || s.startsWith('/\\') || /[\r\n]/.test(s)) return fallback;
	if (/^\/(login|logout|setup|invite)(\/|$|\?)/.test(s)) return fallback;
	return s;
}
