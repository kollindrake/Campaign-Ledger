import { defineConfig } from 'vite';

// Bundles the operations CLI (src/cli/ledger.ts) to build-cli/ledger.js.
// Dependencies stay external and are loaded from node_modules at run time.
export default defineConfig({
	build: {
		ssr: 'src/cli/ledger.ts',
		outDir: 'build-cli',
		emptyOutDir: true,
		target: 'node22',
		rollupOptions: { output: { entryFileNames: 'ledger.js', format: 'es' } }
	}
});
