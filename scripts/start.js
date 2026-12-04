// Production start with sensible local defaults. SvelteKit's form CSRF check
// needs ORIGIN to match the URL in the browser.
const port = process.env.PORT ?? '3000';
process.env.PORT = port;
process.env.ORIGIN ??= `http://localhost:${port}`;
// Banner uploads can be up to 5 MB and homepage images up to 8 MB
// (adapter-node's default limit is 512K).
process.env.BODY_SIZE_LIMIT ??= '32M';
await import('../build/index.js');
