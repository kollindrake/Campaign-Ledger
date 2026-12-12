import fs from 'node:fs';
import path from 'node:path';
import { artSvg } from '#lib/art';
import { LOGIN_IMAGE_FILE, defaultLoginAppearance, normalizeLoginAppearance, svgDataUrl, type LoginAppearance, type LoginLook } from '#lib/login-look';
import type { Campaign, LedgerData, User } from '#lib/types';
import { changed, mutate, uploadsDir } from './store';
import { publishedTheme, readBannerUpload } from './themes';

// The sign-in page's look (Login Page Builder). Settings are saved on the
// campaign; a campaign with none keeps the built-in sign-in page. Before
// sign-in, /login gets only what it draws (LoginLook), and /login/art/* serves
// only the images that look uses (see approvedLoginAsset).

function uploadExists(campaignId: string, file: string | null): file is string {
	if (!file || !LOGIN_IMAGE_FILE.test(file)) return false;
	return fs.existsSync(path.join(uploadsDir(), campaignId.replace(/[^a-z0-9_-]/gi, ''), file));
}

/** The saved settings, or the defaults (with `saved` false) when there are none. */
export function loginAppearance(campaign: Campaign): { appearance: LoginAppearance; saved: boolean; savedAt: string | null; savedBy: string | null } {
	const s = campaign.login;
	return s
		? { appearance: normalizeLoginAppearance(s.appearance), saved: true, savedAt: s.savedAt, savedBy: s.savedBy }
		: { appearance: defaultLoginAppearance(), saved: false, savedAt: null, savedBy: null };
}

/**
 * The campaign banner as login artwork: an uploaded banner image (file name),
 * the generated cover art (a data URL), or nothing (banner off or its image
 * missing: the page falls back to the theme background).
 */
export function bannerArtwork(data: LedgerData, campaign: Campaign): { file: string } | { dataUrl: string } | null {
	const banner = publishedTheme(data, campaign.id).banner;
	if (banner.source === 'upload') return uploadExists(campaign.id, banner.image) ? { file: banner.image } : null;
	if (banner.source === 'cover') return { dataUrl: svgDataUrl(artSvg(campaign.cover, '')) };
	return null;
}

/** The campaign logo from Theme → Branding, when its file still exists. */
export function campaignLogo(data: LedgerData, campaign: Campaign): string | null {
	const logo = publishedTheme(data, campaign.id).banner.logo;
	return uploadExists(campaign.id, logo) ? logo : null;
}

/**
 * What /login draws, for anyone (signed out included). Without saved settings
 * this is the built-in page: theme background, centred solid card, Ledger mark.
 * Image URLs point at /login/art, which serves only these files.
 */
export function publicLoginLook(data: LedgerData, campaign: Campaign | null): LoginLook {
	if (!campaign) return { appearance: defaultLoginAppearance(), imageUrl: null, logoUrl: null, name: 'Campaign Ledger' };
	const { appearance, saved } = loginAppearance(campaign);
	let imageUrl: string | null = null;
	if (appearance.background === 'custom' && uploadExists(campaign.id, appearance.image)) imageUrl = `/login/art/${appearance.image}`;
	else if (appearance.background === 'banner') {
		const art = bannerArtwork(data, campaign);
		imageUrl = art ? ('file' in art ? `/login/art/${art.file}` : art.dataUrl) : null;
	}
	const logo = saved && appearance.showLogo ? campaignLogo(data, campaign) : null;
	// only the fields LoginScene reads; the stored custom image name is already in imageUrl
	return { appearance: { ...appearance, image: null }, imageUrl, logoUrl: logo ? `/login/art/${logo}` : null, name: campaign.name };
}

/** May this uploaded file be served to signed-out visitors? Only if the saved login look shows it. */
export function approvedLoginAsset(data: LedgerData, campaign: Campaign | null, file: string): boolean {
	if (!campaign?.login || !LOGIN_IMAGE_FILE.test(file)) return false;
	const look = publicLoginLook(data, campaign);
	return look.imageUrl === `/login/art/${file}` || look.logoUrl === `/login/art/${file}`;
}

export function readLoginAsset(data: LedgerData, campaign: Campaign | null, file: string) {
	return campaign && approvedLoginAsset(data, campaign, file) ? readBannerUpload(campaign.id, file) : null;
}

export function saveLoginAppearance(campaignId: string, user: User, input: unknown): LoginAppearance {
	const appearance = normalizeLoginAppearance(input);
	mutate(
		(d) => {
			const c = d.campaigns.find((x) => x.id === campaignId)!;
			c.login = { appearance, savedAt: new Date().toISOString(), savedBy: user.name };
			changed('campaigns', c);
		},
		{ tracked: 'save login page' }
	);
	return appearance;
}

/** Back to the built-in sign-in page (the saved settings are removed). */
export function resetLoginAppearance(campaignId: string) {
	mutate(
		(d) => {
			const c = d.campaigns.find((x) => x.id === campaignId)!;
			delete c.login;
			changed('campaigns', c);
		},
		{ tracked: 'reset login page' }
	);
}
