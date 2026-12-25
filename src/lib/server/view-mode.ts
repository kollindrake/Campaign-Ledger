import { AsyncLocalStorage } from 'node:async_hooks';
import type { Cookies } from '@sveltejs/kit';
import type { Campaign } from '#lib/types';

// View modes for one campaign, per browser (a cookie):
//   manage   — the normal Ledger: sidebar, settings, edit controls
//   player   — Player preview: staff see the campaign as a member with no roles
//
// Player preview is enforced on the server, not just hidden in the page: for
// the length of the request the viewer holds only what @everyone holds (see
// grantsOf in ./access), so every visibility check, page and action behaves
// exactly as it does for a player. The real permissions are only used to show
// the "Exit player preview" control.

export type ViewMode = 'manage' | 'player';

const store = new AsyncLocalStorage<{ asPlayer: Set<string> }>();

export const modeCookie = (campaignId: string) => `ledger_mode_${campaignId.replace(/[^a-z0-9_-]/gi, '')}`;

export function readMode(cookies: Cookies, campaignId: string): ViewMode {
	const v = cookies.get(modeCookie(campaignId));
	// A stale 'present' cookie (Presentation mode was removed) reads as manage.
	return v === 'player' ? v : 'manage';
}

/** Run a request with player preview switched on for these campaigns. */
export function withPlayerPreview<T>(campaignIds: string[], fn: () => T): T {
	return store.run({ asPlayer: new Set(campaignIds) }, fn);
}

export function previewingAsPlayer(campaign: Campaign): boolean {
	return store.getStore()?.asPlayer.has(campaign.id) ?? false;
}

/** Player preview is on for this request (an installation serves one campaign). */
export const isPreviewing = () => (store.getStore()?.asPlayer.size ?? 0) > 0;
