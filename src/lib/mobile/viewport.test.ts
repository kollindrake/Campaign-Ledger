import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { LANDSCAPE, PHONE, RAIL } from './viewport';

const styles = (dir: string): string[] =>
	readdirSync(dir, { withFileTypes: true }).flatMap((f) => {
		const p = join(dir, f.name);
		return f.isDirectory() ? styles(p) : /\.(svelte|css)$/.test(f.name) ? [p] : [];
	});

describe('phone layout breakpoints', () => {
	it('every stylesheet that names the landscape-phone size uses the shared queries', () => {
		const odd: string[] = [];
		for (const file of styles('src')) {
			for (const [, query] of readFileSync(file, 'utf8').matchAll(/@media ([^{]*max-height: 500px[^{]*?)\s*\{/g)) {
				if (![PHONE, RAIL, LANDSCAPE].includes(query)) odd.push(`${file}: ${query}`);
			}
		}
		expect(odd).toEqual([]);
	});

	it('the mobile components only style the phone layout', () => {
		for (const file of styles('src/lib/components/mobile')) expect(readFileSync(file, 'utf8'), file).toContain(`@media ${PHONE} {`);
	});
});
