// Gzip for pages and data the app renders itself. Built files under /_app are
// precompressed at build time (brotli and gzip) and never reach this; the HTML
// and JSON of every page did, uncompressed, and they shrink 10 to 20 times
// (a 3,000-entry campaign's dashboard: about 600 KB raw). That matters on
// anything slower than localhost: a Codespaces forward, a tunnel, phone data.
//
// Off with COMPRESS_RESPONSES=false (e.g. behind a proxy that compresses).

const TYPES = /^(text\/(html|plain|css|csv|markdown|xml)|application\/(json|javascript|xml|manifest\+json|ld\+json)|image\/svg\+xml)\b/i;
const MIN_BYTES = 1024;

/** Does the request accept gzip (and not refuse it with q=0)? */
export function acceptsGzip(header: string | null): boolean {
	if (!header) return false;
	for (const part of header.split(',')) {
		const [name, ...params] = part.trim().split(';');
		const coding = name.trim().toLowerCase();
		if (coding !== 'gzip' && coding !== '*') continue;
		const q = params.map((p) => p.trim()).find((p) => p.startsWith('q='));
		return !q || Number(q.slice(2)) > 0;
	}
	return false;
}

/** The response, gzipped when that is worth it and the client accepts it. */
export function compressResponse(request: Request, response: Response): Response {
	if (!response.body || request.method === 'HEAD') return response;
	if (response.status < 200 || response.status === 204 || response.status === 206 || response.status === 304) return response;
	const h = response.headers;
	if (h.has('content-encoding') || h.has('content-range')) return response;
	if (!TYPES.test(h.get('content-type') ?? '')) return response;
	if (/\bno-transform\b/i.test(h.get('cache-control') ?? '')) return response;
	const length = h.get('content-length');
	if (length !== null && Number(length) < MIN_BYTES) return response;
	if (!acceptsGzip(request.headers.get('accept-encoding'))) return response;

	const headers = new Headers(h);
	headers.set('content-encoding', 'gzip');
	headers.delete('content-length');
	const vary = headers.get('vary');
	if (!vary || !/\baccept-encoding\b/i.test(vary)) headers.set('vary', vary ? `${vary}, Accept-Encoding` : 'Accept-Encoding');
	return new Response(response.body.pipeThrough(new CompressionStream('gzip')), { status: response.status, statusText: response.statusText, headers });
}
