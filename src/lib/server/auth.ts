import crypto from 'node:crypto';
import type { Cookies } from '@sveltejs/kit';
import type { Campaign, Invite, User } from '#lib/types';
import { db, mutate } from './store';

export const SESSION_COOKIE = 'ledger_session';
export const LEFT_CAMPAIGN_COOKIE = 'ledger_left_campaign';
export const JOINED_CAMPAIGN_COOKIE = 'ledger_joined_campaign';
export const STEPPED_DOWN_COOKIE = 'ledger_stepped_down_campaign';
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 14; // 14 days
const LEFT_CAMPAIGN_TTL_SECONDS = 60;
const JOINED_CAMPAIGN_TTL_SECONDS = 60;
const STEPPED_DOWN_TTL_SECONDS = 60;
const HOUR_MS = 1000 * 60 * 60;
const DAY_MS = HOUR_MS * 24;

export interface InviteDurationOption {
	id: string;
	label: string;
	ttlMs: number;
}

export const INVITE_DURATION_OPTIONS = [
	{ id: '24h', label: '24 hours', ttlMs: DAY_MS },
	{ id: '7d', label: '7 days', ttlMs: DAY_MS * 7 },
	{ id: '30d', label: '30 days', ttlMs: DAY_MS * 30 }
] as const satisfies readonly InviteDurationOption[];

export type InviteDurationId = (typeof INVITE_DURATION_OPTIONS)[number]['id'];
export const DEFAULT_INVITE_DURATION: InviteDurationId = '7d';

export function parseInviteDuration(raw: string): (typeof INVITE_DURATION_OPTIONS)[number] | null {
	const trimmed = raw.trim();
	return INVITE_DURATION_OPTIONS.find((opt) => opt.id === trimmed) ?? null;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function sessionSecret(): string {
	return process.env.SESSION_SECRET || 'campaign-ledger-local-dev-secret';
}

export function hashPassword(password: string): string {
	const salt = crypto.randomBytes(16).toString('hex');
	const derived = crypto.scryptSync(password, salt, 64).toString('hex');
	return `${salt}:${derived}`;
}

export function verifyPassword(password: string, stored: string | undefined): boolean {
	if (!stored) return false;
	const [salt, hashHex] = stored.split(':');
	if (!salt || !hashHex) return false;
	const expected = Buffer.from(hashHex, 'hex');
	const actual = crypto.scryptSync(password, salt, expected.length);
	return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
}

function sign(payload: string): string {
	return crypto.createHmac('sha256', sessionSecret()).update(payload).digest('base64url');
}

export function createSessionToken(userId: string, nowMs = Date.now()): string {
	const exp = Math.floor(nowMs / 1000) + SESSION_TTL_SECONDS;
	const payload = Buffer.from(JSON.stringify({ uid: userId, exp })).toString('base64url');
	return `${payload}.${sign(payload)}`;
}

export function verifySessionToken(token: string | undefined, nowMs = Date.now()): string | null {
	if (!token) return null;
	const parts = token.split('.');
	if (parts.length !== 2) return null;
	const [payload, sig] = parts;
	const expected = sign(payload);
	const a = Buffer.from(sig);
	const b = Buffer.from(expected);
	if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;

	try {
		const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as { uid?: unknown; exp?: unknown };
		if (typeof parsed.uid !== 'string' || typeof parsed.exp !== 'number') return null;
		if (parsed.exp <= Math.floor(nowMs / 1000)) return null;
		return parsed.uid;
	} catch {
		return null;
	}
}

export function setSessionCookie(cookies: Cookies, userId: string): void {
	cookies.set(SESSION_COOKIE, createSessionToken(userId), {
		path: '/',
		httpOnly: true,
		sameSite: 'lax',
		secure: process.env.NODE_ENV === 'production',
		maxAge: SESSION_TTL_SECONDS
	});
}

export function clearSessionCookie(cookies: Cookies): void {
	cookies.delete(SESSION_COOKIE, { path: '/' });
}

export function setLeftCampaignNotice(cookies: Cookies, campaignName: string): void {
	const name = campaignName.trim();
	if (!name) return;
	cookies.set(LEFT_CAMPAIGN_COOKIE, name, {
		path: '/',
		httpOnly: true,
		sameSite: 'lax',
		secure: process.env.NODE_ENV === 'production',
		maxAge: LEFT_CAMPAIGN_TTL_SECONDS
	});
}

export function consumeLeftCampaignNotice(cookies: Cookies): string | null {
	const raw = cookies.get(LEFT_CAMPAIGN_COOKIE);
	if (raw === undefined) return null;
	cookies.delete(LEFT_CAMPAIGN_COOKIE, { path: '/' });
	const trimmed = raw.trim();
	return trimmed || null;
}

export function setJoinedCampaignNotice(cookies: Cookies, campaignName: string): void {
	const name = campaignName.trim();
	if (!name) return;
	cookies.set(JOINED_CAMPAIGN_COOKIE, name, {
		path: '/',
		httpOnly: true,
		sameSite: 'lax',
		secure: process.env.NODE_ENV === 'production',
		maxAge: JOINED_CAMPAIGN_TTL_SECONDS
	});
}

export function consumeJoinedCampaignNotice(cookies: Cookies): string | null {
	const raw = cookies.get(JOINED_CAMPAIGN_COOKIE);
	if (raw === undefined) return null;
	cookies.delete(JOINED_CAMPAIGN_COOKIE, { path: '/' });
	const trimmed = raw.trim();
	return trimmed || null;
}

export function setSteppedDownNotice(cookies: Cookies, campaignName: string): void {
	const name = campaignName.trim();
	if (!name) return;
	cookies.set(STEPPED_DOWN_COOKIE, name, {
		path: '/',
		httpOnly: true,
		sameSite: 'lax',
		secure: process.env.NODE_ENV === 'production',
		maxAge: STEPPED_DOWN_TTL_SECONDS
	});
}

export function consumeSteppedDownNotice(cookies: Cookies): string | null {
	const raw = cookies.get(STEPPED_DOWN_COOKIE);
	if (raw === undefined) return null;
	cookies.delete(STEPPED_DOWN_COOKIE, { path: '/' });
	const trimmed = raw.trim();
	return trimmed || null;
}

export function safeNextPath(raw: string | null | undefined): string {
	if (!raw) return '/';
	const trimmed = raw.trim();
	if (!trimmed.startsWith('/') || trimmed.startsWith('//') || trimmed.startsWith('/login') || trimmed.startsWith('/logout')) {
		return '/';
	}
	return trimmed;
}

export function authenticateUser(identifier: string, password: string): { ok: true; user: User } | { ok: false; message: string } {
	const needle = identifier.trim().toLowerCase();
	if (!needle || !password) {
		return { ok: false, message: 'Enter your email and password.' };
	}

	const user = db().users.find(
		(u) => u.email?.toLowerCase() === needle || u.handle.toLowerCase() === needle
	);
	if (!user || !verifyPassword(password, user.passwordHash)) {
		return { ok: false, message: 'Invalid email or password.' };
	}
	return { ok: true, user };
}

export function registerUser(input: {
	name: string;
	email: string;
	password: string;
}): { ok: true; user: User } | { ok: false; message: string } {
	const name = input.name.trim();
	const email = input.email.trim().toLowerCase();
	const password = input.password;

	if (!name) return { ok: false, message: 'Display name is required.' };
	if (name.length > 80) return { ok: false, message: 'Display name must be 80 characters or fewer.' };
	if (!EMAIL_RE.test(email)) return { ok: false, message: 'Enter a valid email address.' };
	if (password.length < 8) return { ok: false, message: 'Password must be at least 8 characters.' };
	if (password.length > 128) return { ok: false, message: 'Password must be 128 characters or fewer.' };

	const existing = db().users.find((u) => u.email?.toLowerCase() === email);
	if (existing) return { ok: false, message: 'An account with that email already exists.' };

	const baseHandle = email.split('@')[0].replace(/[^a-z0-9._-]/g, '').slice(0, 24) || 'player';
	const existingHandles = new Set(db().users.map((u) => u.handle.toLowerCase()));
	let handle = baseHandle;
	while (existingHandles.has(handle.toLowerCase())) {
		handle = `${baseHandle}-${crypto.randomBytes(2).toString('hex')}`;
	}

	const user: User = {
		id: `u-${crypto.randomBytes(6).toString('hex')}`,
		name,
		handle,
		email,
		passwordHash: hashPassword(password)
	};

	mutate((d) => {
		d.users.push(user);
	});

	return { ok: true, user };
}

export function createCampaignInvite(
	campaignId: string,
	createdBy: string,
	nowMs = Date.now(),
	duration: InviteDurationId = DEFAULT_INVITE_DURATION
): Invite {
	const option = parseInviteDuration(duration);
	if (!option) {
		throw new Error(`Invalid invite duration: ${duration}`);
	}

	const invite: Invite = {
		token: crypto.randomBytes(18).toString('hex'),
		campaignId,
		createdBy,
		createdAt: new Date(nowMs).toISOString(),
		expiresAt: new Date(nowMs + option.ttlMs).toISOString(),
		usedBy: null,
		usedAt: null
	};

	mutate((d) => {
		if (!d.invites) d.invites = [];
		d.invites.push(invite);
	});

	return invite;
}

export interface InviteHistoryItem {
	token: string;
	status: 'accepted' | 'revoked' | 'expired';
	at: string;
	createdAt: string;
	usedBy: string | null;
	usedByName: string | null;
}

export function activeInvitesForCampaign(campaignId: string, nowMs = Date.now()): Invite[] {
	const nowIso = new Date(nowMs).toISOString();
	return (db().invites ?? [])
		.filter((inv) => inv.campaignId === campaignId && !inv.usedAt && !inv.revokedAt && inv.expiresAt > nowIso)
		.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function recentInviteHistoryForCampaign(
	campaignId: string,
	limit = 10,
	nowMs = Date.now()
): InviteHistoryItem[] {
	const data = db();
	const userNames = new Map(data.users.map((u) => [u.id, u.name]));
	const history: InviteHistoryItem[] = [];

	for (const inv of data.invites ?? []) {
		if (inv.campaignId !== campaignId) continue;
		if (inv.usedAt) {
			const usedBy = inv.usedBy ?? null;
			history.push({
				token: inv.token,
				status: 'accepted',
				at: inv.usedAt,
				createdAt: inv.createdAt,
				usedBy,
				usedByName: usedBy ? (userNames.get(usedBy) ?? null) : null
			});
		} else if (inv.revokedAt) {
			history.push({
				token: inv.token,
				status: 'revoked',
				at: inv.revokedAt,
				createdAt: inv.createdAt,
				usedBy: null,
				usedByName: null
			});
		} else if (Date.parse(inv.expiresAt) <= nowMs) {
			history.push({
				token: inv.token,
				status: 'expired',
				at: inv.expiresAt,
				createdAt: inv.createdAt,
				usedBy: null,
				usedByName: null
			});
		}
	}

	history.sort((a, b) => Date.parse(b.at) - Date.parse(a.at) || b.createdAt.localeCompare(a.createdAt));
	return history.slice(0, Math.max(0, limit));
}

export function findActiveInvite(token: string, nowMs = Date.now()): { invite: Invite; campaign: Campaign } | null {
	const data = db();
	const invite = (data.invites ?? []).find((inv) => inv.token === token);
	if (!invite || invite.usedAt || invite.revokedAt) return null;
	if (Date.parse(invite.expiresAt) <= nowMs) return null;
	const campaign = data.campaigns.find((c) => c.id === invite.campaignId);
	if (!campaign) return null;
	return { invite, campaign };
}

export function acceptCampaignInvite(token: string, userId: string, nowMs = Date.now()): Campaign | null {
	const found = findActiveInvite(token, nowMs);
	if (!found) return null;

	let joinedCampaign: Campaign | null = null;
	mutate((d) => {
		const inv = (d.invites ?? []).find((i) => i.token === token && !i.usedAt && !i.revokedAt);
		const camp = d.campaigns.find((c) => c.id === found.campaign.id);
		if (!inv || !camp) return;
		if (!camp.members.some((m) => m.userId === userId)) {
			camp.members.push({ userId, role: 'player' });
		}
		inv.usedBy = userId;
		inv.usedAt = new Date(nowMs).toISOString();
		joinedCampaign = camp;
	});

	return joinedCampaign;
}

export function revokeCampaignInvite(campaignId: string, token: string, nowMs = Date.now()): boolean {
	const needle = token.trim();
	if (!needle) return false;
	const isActive = (i: Invite) =>
		i.token === needle &&
		i.campaignId === campaignId &&
		!i.usedAt &&
		!i.revokedAt &&
		Date.parse(i.expiresAt) > nowMs;
	const exists = (db().invites ?? []).some(isActive);
	if (!exists) return false;

	let revoked = false;
	mutate((d) => {
		const inv = (d.invites ?? []).find(isActive);
		if (!inv) return;
		inv.revokedAt = new Date(nowMs).toISOString();
		revoked = true;
	});
	return revoked;
}

export function removeCampaignMember(
	campaignId: string,
	userId: string
): { ok: true; memberName: string } | { ok: false; message: string } {
	const needle = userId.trim();
	if (!needle) return { ok: false, message: 'Member not found in this campaign.' };

	const data = db();
	const currentCampaign = data.campaigns.find((c) => c.id === campaignId);
	if (!currentCampaign) return { ok: false, message: 'Campaign not found.' };

	const existing = currentCampaign.members.find((m) => m.userId === needle);
	if (!existing) return { ok: false, message: 'Member not found in this campaign.' };
	if (existing.role === 'gm') {
		return { ok: false, message: 'GMs cannot be removed from the campaign.' };
	}

	const memberName = data.users.find((u) => u.id === needle)?.name ?? 'Player';
	mutate((d) => {
		const camp = d.campaigns.find((c) => c.id === campaignId);
		if (!camp) return;
		const idx = camp.members.findIndex((m) => m.userId === needle && m.role !== 'gm');
		if (idx < 0) return;
		camp.members.splice(idx, 1);
		d.bookmarks = d.bookmarks.filter((b) => !(b.campaignId === campaignId && b.userId === needle));
	});

	return { ok: true, memberName };
}

export function promoteCampaignMember(
	campaignId: string,
	userId: string
): { ok: true; memberName: string } | { ok: false; message: string } {
	const needle = userId.trim();
	if (!needle) return { ok: false, message: 'Member not found in this campaign.' };

	const data = db();
	const currentCampaign = data.campaigns.find((c) => c.id === campaignId);
	if (!currentCampaign) return { ok: false, message: 'Campaign not found.' };

	const existing = currentCampaign.members.find((m) => m.userId === needle);
	if (!existing) return { ok: false, message: 'Member not found in this campaign.' };
	if (existing.role === 'gm') {
		return { ok: false, message: 'This member is already a GM.' };
	}

	const memberName = data.users.find((u) => u.id === needle)?.name ?? 'Player';
	let promoted = false;
	mutate((d) => {
		const camp = d.campaigns.find((c) => c.id === campaignId);
		if (!camp) return;
		const member = camp.members.find((m) => m.userId === needle && m.role !== 'gm');
		if (!member) return;
		member.role = 'gm';
		promoted = true;
	});

	if (!promoted) {
		return { ok: false, message: 'Unable to promote this member.' };
	}

	return { ok: true, memberName };
}

export function stepDownCampaignGm(
	campaignId: string,
	userId: string
): { ok: true; memberName: string } | { ok: false; message: string } {
	const needle = userId.trim();
	if (!needle) return { ok: false, message: 'Member not found in this campaign.' };

	const data = db();
	const currentCampaign = data.campaigns.find((c) => c.id === campaignId);
	if (!currentCampaign) return { ok: false, message: 'Campaign not found.' };

	const existing = currentCampaign.members.find((m) => m.userId === needle);
	if (!existing) return { ok: false, message: 'Member not found in this campaign.' };
	if (existing.role !== 'gm') {
		return { ok: false, message: 'This member is already a player.' };
	}

	const gmCount = currentCampaign.members.filter((m) => m.role === 'gm').length;
	if (gmCount <= 1) {
		return { ok: false, message: 'The sole GM cannot step down to player.' };
	}

	const memberName = data.users.find((u) => u.id === needle)?.name ?? 'GM';
	let steppedDown = false;
	mutate((d) => {
		const camp = d.campaigns.find((c) => c.id === campaignId);
		if (!camp) return;
		const member = camp.members.find((m) => m.userId === needle && m.role === 'gm');
		if (!member) return;
		if (camp.members.filter((m) => m.role === 'gm').length <= 1) return;
		member.role = 'player';
		steppedDown = true;
	});

	if (!steppedDown) {
		return { ok: false, message: 'Unable to step down from GM.' };
	}

	return { ok: true, memberName };
}

export function leaveCampaign(
	campaignId: string,
	userId: string
): { ok: true; campaignName: string } | { ok: false; message: string } {
	const needle = userId.trim();
	if (!needle) return { ok: false, message: 'You are not a member of this campaign.' };

	const data = db();
	const currentCampaign = data.campaigns.find((c) => c.id === campaignId);
	if (!currentCampaign) return { ok: false, message: 'Campaign not found.' };

	const existing = currentCampaign.members.find((m) => m.userId === needle);
	if (!existing) return { ok: false, message: 'You are not a member of this campaign.' };

	if (existing.role === 'gm') {
		const gmCount = currentCampaign.members.filter((m) => m.role === 'gm').length;
		if (gmCount <= 1) {
			return { ok: false, message: 'The sole GM cannot leave the campaign.' };
		}
	}

	let removed = false;
	mutate((d) => {
		const camp = d.campaigns.find((c) => c.id === campaignId);
		if (!camp) return;
		const idx = camp.members.findIndex((m) => m.userId === needle);
		if (idx < 0) return;
		if (camp.members[idx].role === 'gm' && camp.members.filter((m) => m.role === 'gm').length <= 1) {
			return;
		}
		camp.members.splice(idx, 1);
		d.bookmarks = d.bookmarks.filter((b) => !(b.campaignId === campaignId && b.userId === needle));
		removed = true;
	});

	if (!removed) {
		return { ok: false, message: 'Unable to leave this campaign.' };
	}

	return { ok: true, campaignName: currentCampaign.name };
}
