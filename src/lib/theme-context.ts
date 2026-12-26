import { getContext, setContext } from 'svelte';
import type { ThemeBanner, ThemeSidebar } from './types';

// The campaign layout shares the active banner settings with its pages. In
// the Appearance editor's preview frames the editor replaces them live.

const KEY = Symbol('ledger-theme');

export interface ThemeContext {
	readonly banner: ThemeBanner;
	readonly sidebar: ThemeSidebar;
	readonly preview: boolean;
}

export const setThemeContext = (ctx: ThemeContext) => setContext(KEY, ctx);
export const getThemeContext = () => getContext<ThemeContext>(KEY);

/** Message the Appearance editor posts into its preview frames. */
export interface PreviewMessage {
	type: 'ledger-theme-preview';
	css: string;
	banner: ThemeBanner;
	sidebar: ThemeSidebar;
}
