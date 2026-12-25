import { startingRoles } from './auth/roles-upgrade';
import { COVER_PRESETS } from '#lib/covers';
import { DEFAULT_ACCENT } from '#lib/theme';
import { slugify } from '#lib/slug';
import type { Campaign, LedgerData } from '#lib/types';
import { CURRENT_VERSION } from './migrations';
import { createSeed } from './seed';
import { starterCategories } from './maps/defaults';
import { demoSetting } from './env';

// One deployment is one campaign (one knowledge base). More campaigns run as
// separate deployments (for example one GitHub Codespace each), each with its
// own database and storage.
//
// - A new installation starts blank: one campaign with nothing in it and no
//   accounts at all (no default credentials). The Master User is
//   created on /setup while INITIAL_SETUP_ENABLED=true. No directories, entries, templates, relationship types or
//   genre content are created.
// - Demo content exists only when demonstration mode is switched on
//   (DEMO_MODE=true, formerly LEDGER_DEMO, or the slug of one demo campaign). The demo is a single
//   campaign too.
// - A ledger from before this release may hold several campaigns. Nothing is
//   deleted: the deployment serves its primary campaign (LEDGER_CAMPAIGN, else
//   the first one) and the others stay stored, untouched, until they are moved
//   to their own stack with `ledger split-campaign` (see docs/single-campaign.md).

export const DEMO_CAMPAIGNS = ['long-spring', 'ninefold-tide', 'glass-prairie', 'cinder-atlas'] as const;
const DEFAULT_DEMO = 'long-spring';

/** The demo campaign to seed, or null when demonstration mode is off. */
export function demoMode(env: Record<string, string | undefined> = process.env): string | null {
	const v = (demoSetting(env) ?? '').toLowerCase();
	if ((DEMO_CAMPAIGNS as readonly string[]).includes(v)) return v;
	if (v === 'true' || v === '1' || v === 'yes' || env.LEDGER_DEMO_SEED === 'true') return DEFAULT_DEMO;
	return null;
}

export interface BlankOptions {
	campaignName?: string;
	now?: number;
}

/** An empty knowledge base: one campaign, no accounts, nothing else. */
export function createBlank(opts: BlankOptions = {}): LedgerData {
	const now = new Date(opts.now ?? Date.now()).toISOString();
	const name = (opts.campaignName ?? process.env.LEDGER_CAMPAIGN_NAME ?? '').trim().slice(0, 120) || 'My Campaign';
	const slug = slugify(name, 'campaign');
	const preset = 'dusk-river';
	const campaign: Campaign = {
		id: `c-${slug}`,
		worldId: `w-${slug}`,
		slug,
		name,
		tagline: '',
		intro: '',
		layout: 'explore',
		sections: [
			{ id: 's-intro', type: 'intro', title: 'About this campaign', enabled: true },
			{ id: 's-feature', type: 'feature', title: 'Start here', enabled: false },
			{ id: 's-activity', type: 'activity', title: 'Recently edited', enabled: true },
			{ id: 's-last-session', type: 'last-session', title: 'Previously on', enabled: false }
		],
		navGroups: ['world', 'time', 'sessions', 'config'],
		coverPreset: preset,
		cover: COVER_PRESETS[preset].art,
		accent: DEFAULT_ACCENT,
		members: []
	};
	return {
		version: CURRENT_VERSION,
		users: [],
		roles: startingRoles(now),
		worlds: [{ id: campaign.worldId, slug, name, summary: '', members: [], createdAt: now, updatedAt: now, archivedAt: null }],
		directories: [],
		slugRedirects: [],
		campaigns: [campaign],
		entries: [],
		entryPlaces: [],
		gmNotes: [],
		bookmarks: [],
		themes: [],
		relations: [],
		properties: [],
		propertyKits: [],
		reminders: [],
		timelineEras: [],
		timelineElements: [],
		webhooks: [],
		webhookDeliveries: [],
		relationshipTypes: [],
		revisions: [],
		templates: [],
		credentials: [],
		invitations: [],
		sessions: [],
		auditLog: [],
		maps: [],
		mapFolders: [],
		mapMarkerCategories: starterCategories(campaign.worldId, now),
		mapMarkers: [],
		mfa: [],
		authThrottles: [],
		securitySettings: [],
		imports: [],
		importPresets: []
	};
}

type Row = Record<string, unknown>;

/**
 * Only one campaign and its world: every row that belongs to another world or
 * campaign, or points at an entry that is not kept, is left out. Accounts are
 * kept only when they belong to the campaign or its world. Used for the demo
 * and by `ledger split-campaign`. Returns null when the slug is unknown.
 */
export function keepOneCampaign(data: LedgerData, slug: string): LedgerData | null {
	const campaign = data.campaigns.find((c) => c.slug === slug);
	if (!campaign) return null;
	const worldId = campaign.worldId;
	const otherCampaigns = new Set(data.campaigns.filter((c) => c.id !== campaign.id).map((c) => c.id));
	// world-level rows are shared; rows of the world's other campaigns go with those campaigns
	const keepRow = (r: Row) =>
		(typeof r.worldId !== 'string' || r.worldId === worldId) && !(typeof r.campaignId === 'string' && otherCampaigns.has(r.campaignId));
	const entries = data.entries.filter((e) => keepRow(e as unknown as Row));
	const entryIds = new Set(entries.map((e) => e.id));
	const entryOk = (id: unknown) => typeof id !== 'string' || entryIds.has(id);
	const world = data.worlds.find((w) => w.id === worldId);
	const userIds = new Set([...campaign.members.map((m) => m.userId), ...(world?.members ?? []).map((m) => m.userId)]);
	const webhookIds = new Set(data.webhooks.filter((w) => w.campaignId === campaign.id).map((w) => w.id));
	const out = {} as Record<string, unknown>;
	for (const [key, value] of Object.entries(data)) {
		if (!Array.isArray(value)) {
			out[key] = value;
			continue;
		}
		// account rows follow their account
		if (key === 'credentials' || key === 'invitations' || key === 'sessions' || key === 'mfa') {
			out[key] = (value as Row[]).filter((r) => userIds.has(r.userId as string));
			continue;
		}
		out[key] = (value as Row[]).filter((r) => {
			switch (key) {
				case 'users':
					return userIds.has(r.id as string);
				case 'worlds':
					return r.id === worldId;
				case 'campaigns':
					return r.id === campaign.id;
				case 'entries':
					return entryIds.has(r.id as string);
				case 'relations':
					return keepRow(r) && entryOk(r.fromId) && entryOk(r.toId);
				case 'webhookDeliveries':
					return webhookIds.has(r.webhookId as string);
				case 'bookmarks':
					return r.campaignId === campaign.id && entryOk(r.entryId);
				case 'themes':
				case 'propertyKits':
				case 'webhooks':
				case 'reminders':
					return r.campaignId === campaign.id && (key !== 'reminders' || (entryOk(r.calendarId) && entryOk(r.entryId)));
				default:
					return keepRow(r) && entryOk(r.entryId) && entryOk(r.timelineId);
			}
		});
	}
	return structuredClone(out) as unknown as LedgerData;
}

/** The ledger a brand-new installation starts with: blank, or the demo when demonstration mode is on. */
export function createInitial(env: Record<string, string | undefined> = process.env): { data: LedgerData; demo: string | null } {
	const demo = demoMode(env);
	if (!demo) return { data: createBlank(), demo: null };
	return { data: keepOneCampaign(createSeed(), demo)!, demo };
}

/**
 * The campaign this deployment serves: LEDGER_CAMPAIGN (a slug) when it names
 * one, else the first campaign in the ledger.
 */
export function primaryCampaign(data: LedgerData, env: Record<string, string | undefined> = process.env): Campaign | null {
	const want = env.LEDGER_CAMPAIGN?.trim();
	return (want && data.campaigns.find((c) => c.slug === want)) || data.campaigns[0] || null;
}

/** Campaigns kept in the ledger that this deployment does not serve (from before the single-campaign release). */
export function storedOnlyCampaigns(data: LedgerData, env: Record<string, string | undefined> = process.env): Campaign[] {
	const primary = primaryCampaign(data, env);
	return data.campaigns.filter((c) => c.id !== primary?.id);
}

/** The campaign at /c/:slug, only when it is the one this deployment serves (others answer 404 like a missing campaign). */
export function servedCampaign(data: LedgerData, slug: string): Campaign | undefined {
	const p = primaryCampaign(data);
	return p && p.slug === slug ? p : undefined;
}

/** Where this deployment's campaign lives, for redirects from the old /worlds and /admin addresses. */
export function campaignBase(data: LedgerData): string {
	const c = primaryCampaign(data);
	return c ? `/c/${c.slug}` : '/';
}
