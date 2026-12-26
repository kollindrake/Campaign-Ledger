import adapter from '@sveltejs/adapter-node';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vitest/config';
import { scopeViewerCss } from './src/lib/pdf/viewer-css.ts';

export default defineConfig({
	plugins: [
		sveltekit({ adapter: adapter() }),
		// keeps the PDF viewer's styles inside the rulebook reader
		{ name: 'pdf-viewer-css', enforce: 'pre', transform: (css, id) => (/pdf_viewer\.css(\?|$)/.test(id) ? { code: scopeViewerCss(css), map: null } : null) }
	],
	// lightningcss ships only as a native binary; skip it so nothing native is needed.
	build: { cssMinify: false },
	test: { include: ['src/**/*.test.ts'] }
});
