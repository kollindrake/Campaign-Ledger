import { AsyncLocalStorage } from 'node:async_hooks';
import type { Cookies } from '@sveltejs/kit';
import type { Campaign } from '#lib/types';

// View modes for one campaign, per browser (a cookie):
//   manage   — the normal Ledger: sidebar, settings, edit controls
//   present  — read-only presentation: no sidebar or admin controls, full width
//   player   — Player preview: a GM sees the campaign with player permissions
//
// Player preview is enforced on the server, not just hidden in the page: for
// the length of the request the GM's role in that campaign reads as 'player'
// (see roleIn in ./access), so every visibility check, page and action
// behaves exactly as it does for a player. The real role is only used to show
// the "Exit player preview" control.

export type ViewMode = 'manage' | 'present' | 'player';

const store = new AsyncLocalStorage<{ asPlayer: Set<string> }>();

export const modeCookie = (campaignId: string) => `ledger_mode_${campaignId.replace(/[^a-z0-9_-]/gi, '')}`;

export function readMode(cookies: Cookies, campaignId: string): ViewMode {
	const v = cookies.get(modeCookie(campaignId));
	return v === 'present' || v === 'player' ? v : 'manage';
}

/** Run a request with player preview switched on for these campaigns. */
export function withPlayerPreview<T>(campaignIds: string[], fn: () => T): T {
	return store.run({ asPlayer: new Set(campaignIds) }, fn);
}

export function previewingAsPlayer(campaign: Campaign): boolean {
	return store.getStore()?.asPlayer.has(campaign.id) ?? false;
}
