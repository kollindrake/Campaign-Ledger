import { defaultTheme, normalizeTheme } from './theme';
import type { Theme } from './types';

// Theme files: Appearance → Saved themes → Import and export.

/** A theme file for export: the standard settings and custom CSS, without uploaded files (they belong to the campaign). */
export function exportTheme(theme: Theme, name: string): string {
	const t = normalizeTheme(theme);
	return JSON.stringify(
		{
			format: 'campaign-ledger-theme',
			version: 1,
			name,
			theme: { ...t, banner: { ...t.banner, image: null, logo: null, favicon: null, source: t.banner.source === 'upload' ? 'cover' : t.banner.source }, sidebar: defaultTheme().sidebar, background: { ...t.background, image: null } }
		},
		null,
		2
	);
}

/** Read an exported theme file. Images in the current theme are kept, since a file never carries them. */
export function importTheme(text: string, current: Theme): { theme: Theme; name: string } | { error: string } {
	let parsed: { format?: unknown; name?: unknown; theme?: unknown };
	try {
		parsed = JSON.parse(text);
	} catch {
		return { error: 'That file is not a theme: it is not valid JSON.' };
	}
	if (parsed?.format !== 'campaign-ledger-theme' || !parsed.theme) return { error: 'That file is not a Campaign Ledger theme.' };
	const t = normalizeTheme(parsed.theme);
	t.banner.image = current.banner.image;
	t.banner.logo = current.banner.logo;
	t.banner.favicon = current.banner.favicon;
	if (t.banner.source === 'upload' && !t.banner.image) t.banner.source = 'cover';
	t.sidebar = { ...current.sidebar };
	t.background.image = current.background.image;
	return { theme: normalizeTheme(t), name: typeof parsed.name === 'string' ? parsed.name.slice(0, 60) : 'Imported theme' };
}
