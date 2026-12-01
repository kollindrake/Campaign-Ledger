// Production start with sensible local defaults. SvelteKit's form CSRF check
// needs ORIGIN to match the URL in the browser.
const port = process.env.PORT ?? '3000';
process.env.PORT = port;
process.env.ORIGIN ??= `http://localhost:${port}`;
await import('../build/index.js');
