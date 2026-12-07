// The full Lucide set, loaded only when an icon outside the bundled set in
// ./registry.ts is needed: the directory icon picker, or a directory whose GM
// picked such an icon. The server registers the set at start-up instead
// (src/hooks.server.ts), so server-rendered pages always draw every icon.
import { hasAllIcons, registerAllIcons } from './registry';
import { iconState } from './state.svelte';

let pending: Promise<void> | null = null;

/** Load every Lucide icon once; later calls share the same promise. */
export function loadAllIcons(): Promise<void> {
	if (hasAllIcons()) return Promise.resolve();
	// a deep path, so the bundled icons stay tree-shaken in the main chunk
	pending ??= import('lucide/dist/esm/iconsAndAliases.mjs').then((m) => {
		registerAllIcons(m as unknown as Record<string, unknown>);
		iconState.loaded = true;
	});
	return pending;
}
