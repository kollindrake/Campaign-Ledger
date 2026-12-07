// Builds src/lib/icons/catalog.json: every Lucide icon name with its search
// keywords, for the directory icon picker. Run it after upgrading `lucide`:
//
//   npm pack lucide-static@<same version as lucide> && tar xzf lucide-static-*.tgz
//   node scripts/icon-catalog.mjs package/tags.json
//
// Only names the installed `lucide` package can render are kept.
import { readFileSync, writeFileSync } from 'node:fs';
import { icons } from 'lucide';

const tagsPath = process.argv[2];
if (!tagsPath) {
	console.error('Usage: node scripts/icon-catalog.mjs <lucide-static tags.json>');
	process.exit(1);
}
const tags = JSON.parse(readFileSync(tagsPath, 'utf8'));
const pascal = (name) => name.split('-').map((p) => p.charAt(0).toUpperCase() + p.slice(1)).join('');
// 'pin' is kept for Campaign Ledger's own map pin (see ALIASES in src/lib/icons/registry.ts)
const skip = new Set(['pin']);
const out = {};
let missing = 0;
for (const name of Object.keys(tags).sort()) {
	if (skip.has(name)) continue;
	if (!icons[pascal(name)]) {
		missing++;
		continue;
	}
	out[name] = [...new Set(tags[name].map((t) => t.toLowerCase()))].slice(0, 12).join(' ');
}
writeFileSync(new URL('../src/lib/icons/catalog.json', import.meta.url), JSON.stringify(out) + '\n');
console.log(`${Object.keys(out).length} icons written, ${missing} skipped (not in the installed lucide).`);
