import adapter from '@sveltejs/adapter-node';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vitest/config';

export default defineConfig({
	plugins: [sveltekit({ adapter: adapter() })],
	// lightningcss ships only as a native binary; skip it so nothing native is needed.
	build: { cssMinify: false },
	test: { include: ['src/**/*.test.ts'] }
});
