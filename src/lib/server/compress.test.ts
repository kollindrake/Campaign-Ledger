import { describe, expect, it } from 'vitest';
import { gunzipSync } from 'node:zlib';
import { acceptsGzip, compressResponse } from './compress';

const page = '<!doctype html>' + '<li class="item">An entry row</li>'.repeat(200);
const req = (enc: string | null, method = 'GET') => new Request('http://x/c/a', { method, headers: enc ? { 'accept-encoding': enc } : {} });
const res = (body: string | null, headers: Record<string, string> = { 'content-type': 'text/html; charset=utf-8' }, status = 200) => new Response(body, { status, headers });

describe('acceptsGzip', () => {
	it('reads accept-encoding', () => {
		expect(acceptsGzip('gzip, deflate, br')).toBe(true);
		expect(acceptsGzip('br;q=1.0, gzip;q=0.8')).toBe(true);
		expect(acceptsGzip('*')).toBe(true);
		expect(acceptsGzip('gzip;q=0')).toBe(false);
		expect(acceptsGzip('identity')).toBe(false);
		expect(acceptsGzip(null)).toBe(false);
	});
});

describe('compressResponse', () => {
	it('gzips HTML the browser accepts, keeping status and other headers', async () => {
		const original = res(page, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'private, no-store', 'set-cookie': 'a=1; Path=/' });
		const out = compressResponse(req('gzip, br'), original);
		expect(out.headers.get('content-encoding')).toBe('gzip');
		expect(out.headers.get('vary')).toBe('Accept-Encoding');
		expect(out.headers.get('cache-control')).toBe('private, no-store');
		expect(out.headers.getSetCookie()).toEqual(['a=1; Path=/']);
		const bytes = Buffer.from(await out.arrayBuffer());
		expect(bytes.length).toBeLessThan(page.length / 10);
		expect(gunzipSync(bytes).toString()).toBe(page);
	});

	it('adds to an existing vary header', () => {
		const out = compressResponse(req('gzip'), res(page, { 'content-type': 'application/json', vary: 'Cookie' }));
		expect(out.headers.get('vary')).toBe('Cookie, Accept-Encoding');
	});

	it('leaves alone what should not be compressed', () => {
		const keep = [
			[req(null), res(page)],
			[req('identity'), res(page)],
			[req('gzip', 'HEAD'), res(null)],
			[req('gzip'), res(page, { 'content-type': 'image/png' })],
			[req('gzip'), res(page, { 'content-type': 'text/html', 'content-encoding': 'br' })],
			[req('gzip'), res(page, { 'content-type': 'text/html', 'cache-control': 'no-transform' })],
			[req('gzip'), res('short', { 'content-type': 'text/plain', 'content-length': '5' })],
			[req('gzip'), res(null, {}, 204)]
		] as const;
		for (const [rq, rs] of keep) expect(compressResponse(rq, rs)).toBe(rs);
	});
});
