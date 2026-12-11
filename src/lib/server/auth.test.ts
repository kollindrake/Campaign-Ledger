import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { canView, campaignsFor, gmNoteFor } from '#lib/server/access';
import { createSeed, DEMO_PASSWORD } from '#lib/server/seed';
import { entryDetail, search } from '#lib/server/views';
import type { LedgerData } from '#lib/types';

let tmpDir: string;
let __setData: typeof import('#lib/server/store').__setData;
let db: typeof import('#lib/server/store').db;
let auth: typeof import('#lib/server/auth');
let settingsActions: typeof import('../../routes/c/[campaign]/settings/+page.server').actions;
let inviteActions: typeof import('../../routes/invite/[token]/+page.server').actions;
let leavePost: typeof import('../../routes/c/[campaign]/leave/+server').POST;
let settingsLoad: typeof import('../../routes/c/[campaign]/settings/+page.server').load;
let campaignLayoutLoad: typeof import('../../routes/c/[campaign]/+layout.server').load;
let homeLoad: typeof import('../../routes/+page.server').load;
let layoutLoad: typeof import('../../routes/c/[campaign]/+layout.server').load;

let seed: LedgerData;
const user = (id: string) => db().users.find((u) => u.id === id)!;
const camp = (slug: string) => db().campaigns.find((c) => c.slug === slug)!;

function makeCookies() {
	const store = new Map<string, string>();
	return {
		get: (name: string) => store.get(name),
		set: (name: string, value: string) => {
			store.set(name, value);
		},
		delete: (name: string) => {
			store.delete(name);
		}
	};
}

beforeAll(async () => {
	tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'campaign-ledger-auth-'));
	process.env.LEDGER_DATA = path.join(tmpDir, 'ledger.json');
	({ __setData, db } = await import('#lib/server/store'));
	auth = await import('#lib/server/auth');
	({ actions: settingsActions, load: settingsLoad } = await import('../../routes/c/[campaign]/settings/+page.server'));
	({ actions: inviteActions } = await import('../../routes/invite/[token]/+page.server'));
	({ load: layoutLoad } = await import('../../routes/c/[campaign]/+layout.server'));
	({ POST: leavePost } = await import('../../routes/c/[campaign]/leave/+server'));
	({ load: campaignLayoutLoad } = await import('../../routes/c/[campaign]/+layout.server'));
	({ load: homeLoad } = await import('../../routes/+page.server'));
});

beforeEach(() => {
	seed = createSeed(Date.parse('2026-12-01T00:00:00Z'));
	__setData(seed);
});

afterAll(() => {
	__setData?.(null);
	if (tmpDir) fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe('password hashing and signed sessions', () => {
	it('hashes and verifies passwords safely', () => {
		const hash = auth.hashPassword('correct-horse-battery');
		expect(hash).not.toContain('correct-horse-battery');
		expect(auth.verifyPassword('correct-horse-battery', hash)).toBe(true);
		expect(auth.verifyPassword('wrong-password', hash)).toBe(false);
		expect(auth.verifyPassword('anything', undefined)).toBe(false);
	});

	it('creates and verifies signed session tokens and rejects tampered or expired tokens', () => {
		const now = Date.parse('2026-12-10T12:00:00Z');
		const token = auth.createSessionToken('u-ines', now);
		expect(auth.verifySessionToken(token, now + 1000)).toBe('u-ines');
		expect(auth.verifySessionToken(`${token}x`, now + 1000)).toBeNull();
		expect(auth.verifySessionToken(token, now + 1000 * 60 * 60 * 24 * 30)).toBeNull();
	});

	it('sanitizes post-login redirect targets', () => {
		expect(auth.safeNextPath('/c/long-spring/e/ls-rail')).toBe('/c/long-spring/e/ls-rail');
		expect(auth.safeNextPath('/invite/abc123')).toBe('/invite/abc123');
		expect(auth.safeNextPath('//evil.example/phish')).toBe('/');
		expect(auth.safeNextPath('https://evil.example')).toBe('/');
		expect(auth.safeNextPath('/login?next=/c/long-spring')).toBe('/');
	});
});

describe('registration, sign-in, and player invite flow', () => {
	it('authenticates seeded demo users and rejects bad credentials', () => {
		const ok = auth.authenticateUser('ines@ledger.local', DEMO_PASSWORD);
		expect(ok.ok).toBe(true);
		if (ok.ok) expect(ok.user.id).toBe('u-ines');

		const bad = auth.authenticateUser('ines@ledger.local', 'not-the-password');
		expect(bad).toEqual({ ok: false, message: 'Invalid email or password.' });
	});

	it('registers a new account and rejects duplicate emails or short passwords', () => {
		const short = auth.registerUser({ name: 'Jordan', email: 'jordan@example.com', password: 'short' });
		expect(short).toEqual({ ok: false, message: 'Password must be at least 8 characters.' });

		const created = auth.registerUser({ name: 'Jordan Vega', email: 'Jordan@Example.com', password: 'strong-password' });
		expect(created.ok).toBe(true);
		if (!created.ok) return;

		const dup = auth.registerUser({ name: 'Other', email: 'jordan@example.com', password: 'another-password' });
		expect(dup).toEqual({ ok: false, message: 'An account with that email already exists.' });

		const signedIn = auth.authenticateUser('jordan@example.com', 'strong-password');
		expect(signedIn.ok).toBe(true);
	});

	it('lets a GM generate a single-use invite and restricts the invited player to shared campaign content', async () => {
		// Non-GM player cannot generate an invite
		await expect(
			settingsActions.invite({
				params: { campaign: 'ninefold-tide' },
				locals: { viewer: user('u-dana') }
			} as Parameters<typeof settingsActions.invite>[0])
		).rejects.toThrow();

		// GM generates an invite for Ninefold Tide
		const res = await settingsActions.invite({
			params: { campaign: 'ninefold-tide' },
			locals: { viewer: user('u-ines') }
		} as Parameters<typeof settingsActions.invite>[0]);
		expect('inviteToken' in res).toBe(true);
		if (!('inviteToken' in res)) return;
		const token = res.inviteToken;
		expect(token).toBeTruthy();

		// New player registers and accepts the invite
		const reg = auth.registerUser({ name: 'Jordan Vega', email: 'jordan@table.test', password: 'table-password' });
		expect(reg.ok).toBe(true);
		if (!reg.ok) return;

		const joined = auth.acceptCampaignInvite(token, reg.user.id);
		expect(joined?.slug).toBe('ninefold-tide');

		// Token is single-use: second acceptance fails
		expect(auth.findActiveInvite(token)).toBeNull();
		expect(auth.acceptCampaignInvite(token, user('u-sam').id)).toBeNull();

		// Invited player can access ONLY ninefold-tide
		expect(campaignsFor(db(), reg.user).map((c) => c.slug)).toEqual(['ninefold-tide']);

		const tide = camp('ninefold-tide');
		const longSpring = camp('long-spring');
		const mags = db().entries.find((e) => e.id === 'nt-mags')!;
		const vault = db().entries.find((e) => e.id === 'nt-vault')!;
		const rail = db().entries.find((e) => e.id === 'ls-rail')!;

		// Can view shared entries in invited campaign, but NOT GM-only entries, GM notes, or other campaigns
		expect(canView(reg.user, tide, mags)).toBe(true);
		expect(canView(reg.user, tide, vault)).toBe(false);
		expect(canView(reg.user, longSpring, rail)).toBe(false);
		expect(gmNoteFor(db(), reg.user, tide, mags)).toBeNull();
		expect(entryDetail(db(), reg.user, tide, 'nt-vault')).toBeNull();
		expect(search(db(), reg.user, tide, 'drowned vault')).toEqual([]);
	});

	it('lets a GM revoke an unused invite link so it can no longer be accepted', async () => {
		const created = await settingsActions.invite({
			params: { campaign: 'ninefold-tide' },
			locals: { viewer: user('u-ines') }
		} as Parameters<typeof settingsActions.invite>[0]);
		expect('inviteToken' in created).toBe(true);
		if (!('inviteToken' in created)) return;
		const token = created.inviteToken;
		const tide = camp('ninefold-tide');

		expect(auth.activeInvitesForCampaign(tide.id).map((i) => i.token)).toContain(token);
		expect(auth.findActiveInvite(token)).not.toBeNull();

		const makeRevokeRequest = (t: string) => {
			const fd = new FormData();
			fd.set('token', t);
			return new Request('http://localhost/c/ninefold-tide/settings?/revokeInvite', {
				method: 'POST',
				body: fd
			});
		};

		// Non-GM player cannot revoke invites
		await expect(
			settingsActions.revokeInvite({
				params: { campaign: 'ninefold-tide' },
				locals: { viewer: user('u-dana') },
				request: makeRevokeRequest(token)
			} as Parameters<typeof settingsActions.revokeInvite>[0])
		).rejects.toThrow();

		// Revoking against the wrong campaign does not invalidate the token
		expect(auth.revokeCampaignInvite(camp('long-spring').id, token)).toBe(false);
		expect(auth.findActiveInvite(token)).not.toBeNull();

		// GM revokes the invite
		const revoked = await settingsActions.revokeInvite({
			params: { campaign: 'ninefold-tide' },
			locals: { viewer: user('u-ines') },
			request: makeRevokeRequest(token)
		} as Parameters<typeof settingsActions.revokeInvite>[0]);
		expect(revoked).toEqual({ inviteStatus: 'Invite link revoked.' });

		// Token is immediately inactive and cannot be accepted
		expect(auth.activeInvitesForCampaign(tide.id).map((i) => i.token)).not.toContain(token);
		expect(auth.findActiveInvite(token)).toBeNull();

		const reg = auth.registerUser({ name: 'Late Arrival', email: 'late@table.test', password: 'table-password' });
		expect(reg.ok).toBe(true);
		if (!reg.ok) return;

		expect(auth.acceptCampaignInvite(token, reg.user.id)).toBeNull();
		expect(campaignsFor(db(), reg.user)).toEqual([]);

		// Revoking the same token again fails cleanly
		const second = await settingsActions.revokeInvite({
			params: { campaign: 'ninefold-tide' },
			locals: { viewer: user('u-ines') },
			request: makeRevokeRequest(token)
		} as Parameters<typeof settingsActions.revokeInvite>[0]);
		expect(second).toMatchObject({
			status: 404,
			data: { inviteError: 'Invite link was not found or is no longer active.' }
		});
	});

	it('rejects revoking an expired invite and preserves its Expired status in history', async () => {
		const tide = camp('ninefold-tide');
		const ines = user('u-ines');
		const DAY_MS = 1000 * 60 * 60 * 24;
		const t0 = Date.parse('2026-12-01T10:00:00Z');

		// Invite expired at exact boundary and after expiration
		const expiredInv = auth.createCampaignInvite(tide.id, ines.id, t0, '24h');
		const expiresMs = Date.parse(expiredInv.expiresAt);

		expect(auth.revokeCampaignInvite(tide.id, expiredInv.token, expiresMs)).toBe(false);
		expect(auth.revokeCampaignInvite(tide.id, expiredInv.token, expiresMs + 60_000)).toBe(false);

		const stored = (db().invites ?? []).find((i) => i.token === expiredInv.token)!;
		expect(stored.revokedAt).toBeUndefined();
		expect(auth.recentInviteHistoryForCampaign(tide.id, 10, expiresMs + 60_000)).toEqual([
			{
				token: expiredInv.token,
				status: 'expired',
				at: expiredInv.expiresAt,
				createdAt: expiredInv.createdAt,
				usedBy: null,
				usedByName: null
			}
		]);

		// Action-level: clicking Revoke on an invite that expired before Date.now() returns the inactive-invite error
		const pastInv = auth.createCampaignInvite(tide.id, ines.id, Date.now() - DAY_MS * 2, '24h');
		const fd = new FormData();
		fd.set('token', pastInv.token);
		const res = await settingsActions.revokeInvite({
			params: { campaign: 'ninefold-tide' },
			locals: { viewer: ines },
			request: new Request('http://localhost/c/ninefold-tide/settings?/revokeInvite', {
				method: 'POST',
				body: fd
			})
		} as Parameters<typeof settingsActions.revokeInvite>[0]);

		expect(res).toMatchObject({
			status: 404,
			data: { inviteError: 'Invite link was not found or is no longer active.' }
		});
		expect((db().invites ?? []).find((i) => i.token === pastInv.token)?.revokedAt).toBeUndefined();
		const loaded = settingsLoad({
			params: { campaign: 'ninefold-tide' },
			locals: { viewer: ines }
		} as Parameters<typeof settingsLoad>[0]);
		expect(loaded.inviteHistory.find((i) => i.token === pastInv.token)).toMatchObject({
			token: pastInv.token,
			status: 'expired',
			at: pastInv.expiresAt
		});

		// Boundary check: 1ms before expiration, revoking still succeeds
		const stillActiveInv = auth.createCampaignInvite(tide.id, ines.id, t0, '24h');
		expect(auth.revokeCampaignInvite(tide.id, stillActiveInv.token, Date.parse(stillActiveInv.expiresAt) - 1)).toBe(true);
	});

	it('lets a GM remove a non-GM player and revokes their campaign access while protecting GMs', async () => {
		const dana = user('u-dana');
		const ines = user('u-ines');
		const tide = camp('ninefold-tide');
		const mags = db().entries.find((e) => e.id === 'nt-mags')!;

		// Dana starts as a member of ninefold-tide with access to shared entries
		expect(campaignsFor(db(), dana).map((c) => c.slug)).toContain('ninefold-tide');
		expect(canView(dana, tide, mags)).toBe(true);
		expect(entryDetail(db(), dana, tide, 'nt-mags')).not.toBeNull();

		// Seed a bookmark for Dana in ninefold-tide to verify cleanup on removal
		db().bookmarks.push({
			userId: dana.id,
			campaignId: tide.id,
			entryId: mags.id,
			createdAt: new Date().toISOString()
		});

		const makeRemoveRequest = (userId: string) => {
			const fd = new FormData();
			fd.set('userId', userId);
			return new Request('http://localhost/c/ninefold-tide/settings?/removeMember', {
				method: 'POST',
				body: fd
			});
		};

		// Non-GM player cannot remove members
		await expect(
			settingsActions.removeMember({
				params: { campaign: 'ninefold-tide' },
				locals: { viewer: dana },
				request: makeRemoveRequest('u-dana')
			} as Parameters<typeof settingsActions.removeMember>[0])
		).rejects.toThrow();

		// GM cannot remove a GM
		const gmAttempt = await settingsActions.removeMember({
			params: { campaign: 'ninefold-tide' },
			locals: { viewer: ines },
			request: makeRemoveRequest(ines.id)
		} as Parameters<typeof settingsActions.removeMember>[0]);
		expect(gmAttempt).toMatchObject({
			status: 400,
			data: { memberError: 'GMs cannot be removed from the campaign.' }
		});
		expect(camp('ninefold-tide').members.some((m) => m.userId === ines.id)).toBe(true);

		// GM removes Dana from Ninefold Tide
		const removed = await settingsActions.removeMember({
			params: { campaign: 'ninefold-tide' },
			locals: { viewer: ines },
			request: makeRemoveRequest(dana.id)
		} as Parameters<typeof settingsActions.removeMember>[0]);
		expect(removed).toEqual({ memberStatus: 'Removed Dana Reyes from The Ninefold Tide.' });

		// Dana loses all access to ninefold-tide, including shared entries, search, and bookmarks
		const updatedTide = camp('ninefold-tide');
		expect(updatedTide.members.some((m) => m.userId === dana.id)).toBe(false);
		expect(campaignsFor(db(), dana).map((c) => c.slug)).not.toContain('ninefold-tide');
		expect(canView(dana, updatedTide, mags)).toBe(false);
		expect(entryDetail(db(), dana, updatedTide, 'nt-mags')).toBeNull();
		expect(search(db(), dana, updatedTide, 'mags')).toEqual([]);
		expect(db().bookmarks.some((b) => b.campaignId === tide.id && b.userId === dana.id)).toBe(false);

		// Dana still keeps access to other campaigns they belong to
		expect(campaignsFor(db(), dana).length).toBeGreaterThan(0);

		// Removing the same player again returns a 400 failure
		const repeat = await settingsActions.removeMember({
			params: { campaign: 'ninefold-tide' },
			locals: { viewer: ines },
			request: makeRemoveRequest(dana.id)
		} as Parameters<typeof settingsActions.removeMember>[0]);
		expect(repeat).toMatchObject({
			status: 400,
			data: { memberError: 'Member not found in this campaign.' }
		});
	});

	it('filters and orders recent invite history per campaign (including expired invites) and exposes it in settings load', () => {
		const tide = camp('ninefold-tide');
		const longSpring = camp('long-spring');
		const ines = user('u-ines');

		const regA = auth.registerUser({ name: 'Morgan Bell', email: 'morgan@table.test', password: 'table-password' });
		const regB = auth.registerUser({ name: 'Tessa Ward', email: 'tessa@table.test', password: 'table-password' });
		expect(regA.ok && regB.ok).toBe(true);
		if (!regA.ok || !regB.ok) return;

		const t0 = Date.parse('2026-12-01T10:00:00Z');
		const DAY_MS = 1000 * 60 * 60 * 24;
		// Active invite for Ninefold Tide (should NOT appear in history)
		const activeInv = auth.createCampaignInvite(tide.id, ines.id, Date.now());

		// Expired unused 24h invite for Ninefold Tide expiring between revokedFirst (+30m) and acceptedMiddle (+60m)
		const expiredMiddle = auth.createCampaignInvite(tide.id, ines.id, t0 - DAY_MS + 1000 * 60 * 45, '24h');

		// Earlier created invite, accepted LATER (+90m -> should appear FIRST)
		const acceptedLater = auth.createCampaignInvite(tide.id, ines.id, t0);
		// Later created invite, revoked EARLIER (+30m -> should appear FOURTH)
		const revokedFirst = auth.createCampaignInvite(tide.id, ines.id, t0 + 1000 * 60 * 10);
		// Another invite, accepted at +60m (should appear SECOND)
		const acceptedMiddle = auth.createCampaignInvite(tide.id, ines.id, t0 + 1000 * 60 * 20);

		// Invites for a different campaign (should NOT appear in Ninefold Tide history)
		const otherCampInv = auth.createCampaignInvite(longSpring.id, ines.id, t0 + 1000 * 60 * 5);
		const otherCampExpired = auth.createCampaignInvite(longSpring.id, ines.id, t0 - DAY_MS * 2, '24h');

		expect(auth.revokeCampaignInvite(tide.id, revokedFirst.token, t0 + 1000 * 60 * 30)).toBe(true);
		expect(auth.acceptCampaignInvite(acceptedMiddle.token, regA.user.id, t0 + 1000 * 60 * 60)).not.toBeNull();
		expect(auth.acceptCampaignInvite(acceptedLater.token, regB.user.id, t0 + 1000 * 60 * 90)).not.toBeNull();
		expect(auth.revokeCampaignInvite(longSpring.id, otherCampInv.token, t0 + 1000 * 60 * 120)).toBe(true);

		const tideHistory = auth.recentInviteHistoryForCampaign(tide.id);
		expect(tideHistory).toEqual([
			{
				token: acceptedLater.token,
				status: 'accepted',
				at: new Date(t0 + 1000 * 60 * 90).toISOString(),
				createdAt: acceptedLater.createdAt,
				usedBy: regB.user.id,
				usedByName: 'Tessa Ward'
			},
			{
				token: acceptedMiddle.token,
				status: 'accepted',
				at: new Date(t0 + 1000 * 60 * 60).toISOString(),
				createdAt: acceptedMiddle.createdAt,
				usedBy: regA.user.id,
				usedByName: 'Morgan Bell'
			},
			{
				token: expiredMiddle.token,
				status: 'expired',
				at: expiredMiddle.expiresAt,
				createdAt: expiredMiddle.createdAt,
				usedBy: null,
				usedByName: null
			},
			{
				token: revokedFirst.token,
				status: 'revoked',
				at: new Date(t0 + 1000 * 60 * 30).toISOString(),
				createdAt: revokedFirst.createdAt,
				usedBy: null,
				usedByName: null
			}
		]);

		// Expiration boundary: unused invite only appears once nowMs reaches expiresAt
		const expiredMs = Date.parse(expiredMiddle.expiresAt);
		expect(
			auth.recentInviteHistoryForCampaign(tide.id, 10, expiredMs - 1).some((i) => i.token === expiredMiddle.token)
		).toBe(false);
		expect(
			auth.recentInviteHistoryForCampaign(tide.id, 10, expiredMs).some((i) => i.token === expiredMiddle.token && i.status === 'expired')
		).toBe(true);

		// Limit parameter caps returned rows
		expect(auth.recentInviteHistoryForCampaign(tide.id, 3).map((i) => i.token)).toEqual([
			acceptedLater.token,
			acceptedMiddle.token,
			expiredMiddle.token
		]);

		// Other campaign only sees its own history (revoked + expired)
		expect(auth.recentInviteHistoryForCampaign(longSpring.id).map((i) => ({ token: i.token, status: i.status }))).toEqual([
			{ token: otherCampInv.token, status: 'revoked' },
			{ token: otherCampExpired.token, status: 'expired' }
		]);

		// Settings load exposes active invites with expiresAt and campaign-scoped inviteHistory
		const loaded = settingsLoad({
			params: { campaign: 'ninefold-tide' },
			locals: { viewer: ines }
		} as Parameters<typeof settingsLoad>[0]);

		expect(loaded.invites).toEqual([{ token: activeInv.token, expiresAt: activeInv.expiresAt }]);
		expect(loaded.defaultInviteDuration).toBe('7d');
		expect(loaded.inviteDurations.map((d) => d.id)).toEqual(['24h', '7d', '30d']);
		expect(loaded.inviteHistory.map((i) => ({ token: i.token, status: i.status, usedByName: i.usedByName }))).toEqual([
			{ token: acceptedLater.token, status: 'accepted', usedByName: 'Tessa Ward' },
			{ token: acceptedMiddle.token, status: 'accepted', usedByName: 'Morgan Bell' },
			{ token: expiredMiddle.token, status: 'expired', usedByName: null },
			{ token: revokedFirst.token, status: 'revoked', usedByName: null }
		]);
	});

	it('lets a non-GM player leave a campaign, clears their bookmarks, and redirects to remaining campaigns', async () => {
		const dana = user('u-dana');
		const ines = user('u-ines');
		const tide = camp('ninefold-tide');
		const otherCamp = campaignsFor(db(), dana).find((c) => c.id !== tide.id)!;
		const mags = db().entries.find((e) => e.id === 'nt-mags')!;
		const otherEntry = db().entries.find((e) => e.campaignId === otherCamp.id)!;

		// Seed bookmarks for Dana in both campaigns and for Ines in ninefold-tide
		db().bookmarks.push(
			{ userId: dana.id, campaignId: tide.id, entryId: mags.id, createdAt: new Date().toISOString() },
			{ userId: dana.id, campaignId: otherCamp.id, entryId: otherEntry.id, createdAt: new Date().toISOString() },
			{ userId: ines.id, campaignId: tide.id, entryId: mags.id, createdAt: new Date().toISOString() }
		);

		const cookies = makeCookies();
		let redirectErr: unknown;
		try {
			await leavePost({
				params: { campaign: 'ninefold-tide' },
				locals: { viewer: dana },
				cookies
			} as unknown as Parameters<typeof leavePost>[0]);
		} catch (e) {
			redirectErr = e;
		}
		expect(redirectErr).toMatchObject({ status: 303, location: `/c/${otherCamp.slug}` });
		expect(cookies.get(auth.LEFT_CAMPAIGN_COOKIE)).toBe('The Ninefold Tide');

		// Landing on a remaining campaign consumes the confirmation notice once
		const nextLayout = campaignLayoutLoad({
			params: { campaign: otherCamp.slug },
			locals: { viewer: dana },
			cookies
		} as unknown as Parameters<typeof campaignLayoutLoad>[0]);
		expect(nextLayout.leftCampaign).toBe('The Ninefold Tide');
		expect(cookies.get(auth.LEFT_CAMPAIGN_COOKIE)).toBeUndefined();

		const reloadLayout = campaignLayoutLoad({
			params: { campaign: otherCamp.slug },
			locals: { viewer: dana },
			cookies
		} as unknown as Parameters<typeof campaignLayoutLoad>[0]);
		expect(reloadLayout.leftCampaign).toBeNull();

		// Dana loses all access to ninefold-tide
		const updatedTide = camp('ninefold-tide');
		expect(updatedTide.members.some((m) => m.userId === dana.id)).toBe(false);
		expect(campaignsFor(db(), dana).map((c) => c.slug)).not.toContain('ninefold-tide');
		expect(canView(dana, updatedTide, mags)).toBe(false);
		expect(entryDetail(db(), dana, updatedTide, 'nt-mags')).toBeNull();
		expect(search(db(), dana, updatedTide, 'mags')).toEqual([]);

		// Dana's bookmarks in ninefold-tide are cleared, while other bookmarks remain intact
		expect(db().bookmarks.some((b) => b.campaignId === tide.id && b.userId === dana.id)).toBe(false);
		expect(db().bookmarks.some((b) => b.campaignId === otherCamp.id && b.userId === dana.id)).toBe(true);
		expect(db().bookmarks.some((b) => b.campaignId === tide.id && b.userId === ines.id)).toBe(true);

		// Calling leave again as a non-member returns 404
		await expect(
			leavePost({
				params: { campaign: 'ninefold-tide' },
				locals: { viewer: dana },
				cookies: makeCookies()
			} as unknown as Parameters<typeof leavePost>[0])
		).rejects.toMatchObject({ status: 404 });

		// Leaving the last remaining campaign redirects to / and exposes the notice on the empty home page
		const reg = auth.registerUser({ name: 'Solo Player', email: 'solo@table.test', password: 'table-password' });
		expect(reg.ok).toBe(true);
		if (!reg.ok) return;
		const inv = auth.createCampaignInvite(tide.id, ines.id);
		expect(auth.acceptCampaignInvite(inv.token, reg.user.id)?.slug).toBe('ninefold-tide');

		const emptyCookies = makeCookies();
		let emptyRedirect: unknown;
		try {
			await leavePost({
				params: { campaign: 'ninefold-tide' },
				locals: { viewer: reg.user },
				cookies: emptyCookies
			} as unknown as Parameters<typeof leavePost>[0]);
		} catch (e) {
			emptyRedirect = e;
		}
		expect(emptyRedirect).toMatchObject({ status: 303, location: '/' });
		expect(campaignsFor(db(), reg.user)).toEqual([]);
		expect(emptyCookies.get(auth.LEFT_CAMPAIGN_COOKIE)).toBe('The Ninefold Tide');

		const emptyHome = homeLoad({
			locals: { viewer: reg.user },
			cookies: emptyCookies
		} as unknown as Parameters<typeof homeLoad>[0]);
		expect(emptyHome.leftCampaign).toBe('The Ninefold Tide');
		expect(emptyCookies.get(auth.LEFT_CAMPAIGN_COOKIE)).toBeUndefined();

		const reloadHome = homeLoad({
			locals: { viewer: reg.user },
			cookies: emptyCookies
		} as unknown as Parameters<typeof homeLoad>[0]);
		expect(reloadHome.leftCampaign).toBeNull();
	});

	it('prevents a sole GM from leaving a campaign while allowing a co-GM to leave', async () => {
		const ines = user('u-ines');
		const dana = user('u-dana');
		const tide = camp('ninefold-tide');
		const mags = db().entries.find((e) => e.id === 'nt-mags')!;

		db().bookmarks.push({
			userId: ines.id,
			campaignId: tide.id,
			entryId: mags.id,
			createdAt: new Date().toISOString()
		});

		// Sole GM cannot leave via helper or endpoint
		expect(auth.leaveCampaign(tide.id, ines.id)).toEqual({
			ok: false,
			message: 'The sole GM cannot leave the campaign.'
		});

		const gmCookies = makeCookies();
		await expect(
			leavePost({
				params: { campaign: 'ninefold-tide' },
				locals: { viewer: ines },
				cookies: gmCookies
			} as unknown as Parameters<typeof leavePost>[0])
		).rejects.toMatchObject({
			status: 400,
			body: { message: 'The sole GM cannot leave the campaign.' }
		});
		expect(gmCookies.get(auth.LEFT_CAMPAIGN_COOKIE)).toBeUndefined();

		// Sole GM stays a member and keeps bookmarks
		expect(camp('ninefold-tide').members.some((m) => m.userId === ines.id && m.role === 'gm')).toBe(true);
		expect(db().bookmarks.some((b) => b.campaignId === tide.id && b.userId === ines.id)).toBe(true);

		// Unauthenticated requests are rejected
		await expect(
			leavePost({
				params: { campaign: 'ninefold-tide' },
				locals: { viewer: null }
			} as Parameters<typeof leavePost>[0])
		).rejects.toMatchObject({ status: 401 });

		// When a campaign has a second GM, one GM can leave, and the remaining sole GM is then protected
		const danaMember = camp('ninefold-tide').members.find((m) => m.userId === dana.id)!;
		danaMember.role = 'gm';

		expect(auth.leaveCampaign(tide.id, ines.id)).toEqual({
			ok: true,
			campaignName: 'The Ninefold Tide'
		});
		expect(camp('ninefold-tide').members.some((m) => m.userId === ines.id)).toBe(false);
		expect(db().bookmarks.some((b) => b.campaignId === tide.id && b.userId === ines.id)).toBe(false);

		// Dana is now the sole GM and cannot leave
		expect(auth.leaveCampaign(tide.id, dana.id)).toEqual({
			ok: false,
			message: 'The sole GM cannot leave the campaign.'
		});
		expect(camp('ninefold-tide').members.some((m) => m.userId === dana.id && m.role === 'gm')).toBe(true);
	});

	it('supports custom invite expiration durations and rejects invalid values', async () => {
		const tide = camp('ninefold-tide');
		const ines = user('u-ines');
		const t0 = Date.parse('2026-12-10T12:00:00Z');
		const DAY_MS = 1000 * 60 * 60 * 24;

		// Unit-level duration handling and expiration boundaries
		const defaultInv = auth.createCampaignInvite(tide.id, ines.id, t0);
		expect(Date.parse(defaultInv.expiresAt) - t0).toBe(DAY_MS * 7);

		const dayInv = auth.createCampaignInvite(tide.id, ines.id, t0, '24h');
		expect(Date.parse(dayInv.expiresAt) - t0).toBe(DAY_MS);
		expect(auth.findActiveInvite(dayInv.token, t0 + DAY_MS - 1)).not.toBeNull();
		expect(auth.findActiveInvite(dayInv.token, t0 + DAY_MS)).toBeNull();

		const monthInv = auth.createCampaignInvite(tide.id, ines.id, t0, '30d');
		expect(Date.parse(monthInv.expiresAt) - t0).toBe(DAY_MS * 30);
		expect(auth.findActiveInvite(monthInv.token, t0 + DAY_MS * 29)).not.toBeNull();
		expect(auth.findActiveInvite(monthInv.token, t0 + DAY_MS * 30)).toBeNull();

		expect(auth.parseInviteDuration('24h')?.ttlMs).toBe(DAY_MS);
		expect(auth.parseInviteDuration('7d')?.ttlMs).toBe(DAY_MS * 7);
		expect(auth.parseInviteDuration('30d')?.ttlMs).toBe(DAY_MS * 30);
		expect(auth.parseInviteDuration('999d')).toBeNull();
		expect(auth.parseInviteDuration('')).toBeNull();
		expect(() => auth.createCampaignInvite(tide.id, ines.id, t0, '999d' as never)).toThrow(/Invalid invite duration/);

		// Action-level validation via settings ?/invite
		const makeInviteRequest = (expiresIn?: string) => {
			const fd = new FormData();
			if (expiresIn !== undefined) fd.set('expiresIn', expiresIn);
			return new Request('http://localhost/c/ninefold-tide/settings?/invite', {
				method: 'POST',
				body: fd
			});
		};

		for (const [id, expectedMs] of [
			['24h', DAY_MS],
			['7d', DAY_MS * 7],
			['30d', DAY_MS * 30]
		] as const) {
			const res = await settingsActions.invite({
				params: { campaign: 'ninefold-tide' },
				locals: { viewer: ines },
				request: makeInviteRequest(id)
			} as Parameters<typeof settingsActions.invite>[0]);
			expect('inviteToken' in res).toBe(true);
			if (!('inviteToken' in res)) continue;
			const stored = (db().invites ?? []).find((i) => i.token === res.inviteToken)!;
			expect(Date.parse(stored.expiresAt) - Date.parse(stored.createdAt)).toBe(expectedMs);
		}

		// Omitting expiresIn defaults to 7 days
		const omitted = await settingsActions.invite({
			params: { campaign: 'ninefold-tide' },
			locals: { viewer: ines },
			request: makeInviteRequest()
		} as Parameters<typeof settingsActions.invite>[0]);
		expect('inviteToken' in omitted).toBe(true);
		if ('inviteToken' in omitted) {
			const stored = (db().invites ?? []).find((i) => i.token === omitted.inviteToken)!;
			expect(Date.parse(stored.expiresAt) - Date.parse(stored.createdAt)).toBe(DAY_MS * 7);
		}

		// Invalid values return 400 and do not create an invite
		const countBefore = (db().invites ?? []).length;
		for (const bad of ['', '999d', 'never', '-1d', '1h']) {
			const rejected = await settingsActions.invite({
				params: { campaign: 'ninefold-tide' },
				locals: { viewer: ines },
				request: makeInviteRequest(bad)
			} as Parameters<typeof settingsActions.invite>[0]);
			expect(rejected).toMatchObject({
				status: 400,
				data: { inviteError: 'Choose a valid invite expiration duration.' }
			});
		}
		expect((db().invites ?? []).length).toBe(countBefore);
	});

	it('lets a GM promote a player to co-GM so the original GM can step down while keeping the last GM protected', async () => {
		const ines = user('u-ines');
		const dana = user('u-dana');
		const sam = user('u-sam');
		const tide = camp('ninefold-tide');
		const vault = db().entries.find((e) => e.id === 'nt-vault')!;
		const mags = db().entries.find((e) => e.id === 'nt-mags')!;

		const mockCookies = { get: () => undefined, set: () => {} };
		const loadLayout = (viewer: typeof ines) =>
			layoutLoad({
				params: { campaign: 'ninefold-tide' },
				locals: { viewer },
				cookies: mockCookies
			} as unknown as Parameters<typeof layoutLoad>[0]);

		const makePromoteRequest = (userId: string) => {
			const fd = new FormData();
			fd.set('userId', userId);
			return new Request('http://localhost/c/ninefold-tide/settings?/promoteMember', {
				method: 'POST',
				body: fd
			});
		};

		// Initially, sole GM cannot leave, player can leave
		expect(loadLayout(ines).canLeave).toBe(false);
		expect(loadLayout(dana).canLeave).toBe(true);
		expect(canView(dana, tide, vault)).toBe(false);
		expect(gmNoteFor(db(), dana, tide, mags)).toBeNull();

		// Non-GM player cannot promote members (including themselves)
		await expect(
			settingsActions.promoteMember({
				params: { campaign: 'ninefold-tide' },
				locals: { viewer: dana },
				request: makePromoteRequest(dana.id)
			} as Parameters<typeof settingsActions.promoteMember>[0])
		).rejects.toThrow();

		// Promoting an existing GM fails cleanly
		const alreadyGm = await settingsActions.promoteMember({
			params: { campaign: 'ninefold-tide' },
			locals: { viewer: ines },
			request: makePromoteRequest(ines.id)
		} as Parameters<typeof settingsActions.promoteMember>[0]);
		expect(alreadyGm).toMatchObject({
			status: 400,
			data: { memberError: 'This member is already a GM.' }
		});

		// Promoting a non-member fails cleanly
		const nonMember = await settingsActions.promoteMember({
			params: { campaign: 'ninefold-tide' },
			locals: { viewer: ines },
			request: makePromoteRequest(sam.id)
		} as Parameters<typeof settingsActions.promoteMember>[0]);
		expect(nonMember).toMatchObject({
			status: 400,
			data: { memberError: 'Member not found in this campaign.' }
		});

		// GM promotes Dana to co-GM
		const promoted = await settingsActions.promoteMember({
			params: { campaign: 'ninefold-tide' },
			locals: { viewer: ines },
			request: makePromoteRequest(dana.id)
		} as Parameters<typeof settingsActions.promoteMember>[0]);
		expect(promoted).toEqual({ memberStatus: 'Promoted Dana Reyes to GM.' });

		// Dana now has GM permissions and both GMs can see the Leave campaign action
		const updatedTide = camp('ninefold-tide');
		expect(updatedTide.members.find((m) => m.userId === dana.id)?.role).toBe('gm');
		expect(canView(dana, updatedTide, vault)).toBe(true);
		expect(settingsLoad({ params: { campaign: 'ninefold-tide' }, locals: { viewer: dana } } as Parameters<typeof settingsLoad>[0]).members).toEqual(
			expect.arrayContaining([
				{ id: ines.id, name: ines.name, role: 'gm' },
				{ id: dana.id, name: dana.name, role: 'gm' }
			])
		);
		expect(loadLayout(ines).canLeave).toBe(true);
		expect(loadLayout(dana).canLeave).toBe(true);

		// Promoting Dana a second time fails cleanly
		const repeatPromote = await settingsActions.promoteMember({
			params: { campaign: 'ninefold-tide' },
			locals: { viewer: ines },
			request: makePromoteRequest(dana.id)
		} as Parameters<typeof settingsActions.promoteMember>[0]);
		expect(repeatPromote).toMatchObject({
			status: 400,
			data: { memberError: 'This member is already a GM.' }
		});

		// Original GM can now step down via the leave endpoint
		let leaveRedirect: unknown;
		try {
			await leavePost({
				params: { campaign: 'ninefold-tide' },
				locals: { viewer: ines },
				cookies: makeCookies()
			} as unknown as Parameters<typeof leavePost>[0]);
		} catch (e) {
			leaveRedirect = e;
		}
		expect(leaveRedirect).toMatchObject({ status: 303, location: '/c/long-spring' });
		expect(camp('ninefold-tide').members.some((m) => m.userId === ines.id)).toBe(false);

		// Dana is now the sole remaining GM: canLeave flips to false and leaving is blocked
		expect(loadLayout(dana).canLeave).toBe(false);
		await expect(
			leavePost({
				params: { campaign: 'ninefold-tide' },
				locals: { viewer: dana },
				cookies: makeCookies()
			} as unknown as Parameters<typeof leavePost>[0])
		).rejects.toMatchObject({
			status: 400,
			body: { message: 'The sole GM cannot leave the campaign.' }
		});
		expect(camp('ninefold-tide').members.some((m) => m.userId === dana.id && m.role === 'gm')).toBe(true);
	});

	it('sets a one-time joined campaign notice when accepting an invite as an existing user or after signing up', async () => {
		const ines = user('u-ines');
		const sam = user('u-sam');
		const tide = camp('ninefold-tide');

		// 1. Existing user accepts an invite
		const existingInvite = auth.createCampaignInvite(tide.id, ines.id);
		const acceptCookies = makeCookies();
		let acceptRedirect: unknown;
		try {
			await inviteActions.accept({
				params: { token: existingInvite.token },
				locals: { viewer: sam },
				cookies: acceptCookies
			} as unknown as Parameters<typeof inviteActions.accept>[0]);
		} catch (e) {
			acceptRedirect = e;
		}
		expect(acceptRedirect).toMatchObject({ status: 303, location: '/c/ninefold-tide' });
		expect(acceptCookies.get(auth.JOINED_CAMPAIGN_COOKIE)).toBe('The Ninefold Tide');

		const firstLoad = campaignLayoutLoad({
			params: { campaign: 'ninefold-tide' },
			locals: { viewer: sam },
			cookies: acceptCookies
		} as unknown as Parameters<typeof campaignLayoutLoad>[0]);
		expect(firstLoad.joinedCampaign).toBe('The Ninefold Tide');
		expect(acceptCookies.get(auth.JOINED_CAMPAIGN_COOKIE)).toBeUndefined();

		const reloadLoad = campaignLayoutLoad({
			params: { campaign: 'ninefold-tide' },
			locals: { viewer: sam },
			cookies: acceptCookies
		} as unknown as Parameters<typeof campaignLayoutLoad>[0]);
		expect(reloadLoad.joinedCampaign).toBeNull();

		// Reusing the already-used invite fails and does not set the notice cookie
		const badAcceptCookies = makeCookies();
		const failedAccept = await inviteActions.accept({
			params: { token: existingInvite.token },
			locals: { viewer: sam },
			cookies: badAcceptCookies
		} as unknown as Parameters<typeof inviteActions.accept>[0]);
		expect(failedAccept).toMatchObject({ status: 400 });
		expect(badAcceptCookies.get(auth.JOINED_CAMPAIGN_COOKIE)).toBeUndefined();

		// 2. New user signs up and joins through an invite
		const signupInvite = auth.createCampaignInvite(tide.id, ines.id);
		const signupCookies = makeCookies();
		const fd = new FormData();
		fd.set('name', 'Rowan Hale');
		fd.set('email', 'rowan@table.test');
		fd.set('password', 'table-password');
		const signupReq = new Request(`http://localhost/invite/${signupInvite.token}?/signupAndJoin`, {
			method: 'POST',
			body: fd
		});

		let signupRedirect: unknown;
		try {
			await inviteActions.signupAndJoin({
				params: { token: signupInvite.token },
				request: signupReq,
				cookies: signupCookies
			} as unknown as Parameters<typeof inviteActions.signupAndJoin>[0]);
		} catch (e) {
			signupRedirect = e;
		}
		expect(signupRedirect).toMatchObject({ status: 303, location: '/c/ninefold-tide' });
		expect(signupCookies.get(auth.SESSION_COOKIE)).toBeTruthy();
		expect(signupCookies.get(auth.JOINED_CAMPAIGN_COOKIE)).toBe('The Ninefold Tide');

		const newUser = db().users.find((u) => u.email === 'rowan@table.test')!;
		const signupFirstLoad = campaignLayoutLoad({
			params: { campaign: 'ninefold-tide' },
			locals: { viewer: newUser },
			cookies: signupCookies
		} as unknown as Parameters<typeof campaignLayoutLoad>[0]);
		expect(signupFirstLoad.joinedCampaign).toBe('The Ninefold Tide');
		expect(signupCookies.get(auth.JOINED_CAMPAIGN_COOKIE)).toBeUndefined();

		const signupReloadLoad = campaignLayoutLoad({
			params: { campaign: 'ninefold-tide' },
			locals: { viewer: newUser },
			cookies: signupCookies
		} as unknown as Parameters<typeof campaignLayoutLoad>[0]);
		expect(signupReloadLoad.joinedCampaign).toBeNull();
	});

	it('lets a co-GM step down to player without leaving while protecting the sole remaining GM', async () => {
		const ines = user('u-ines');
		const dana = user('u-dana');
		const sam = user('u-sam');
		const tide = camp('ninefold-tide');
		const vault = db().entries.find((e) => e.id === 'nt-vault')!;
		const mags = db().entries.find((e) => e.id === 'nt-mags')!;

		const loadSettings = (viewer: typeof ines) =>
			settingsLoad({
				params: { campaign: 'ninefold-tide' },
				locals: { viewer }
			} as Parameters<typeof settingsLoad>[0]);

		// Seed bookmarks on both a shared entry and a GM-only entry for Ines
		db().bookmarks.push(
			{ userId: ines.id, campaignId: tide.id, entryId: mags.id, createdAt: new Date().toISOString() },
			{ userId: ines.id, campaignId: tide.id, entryId: vault.id, createdAt: new Date().toISOString() }
		);

		// Initially Ines is the sole GM: canStepDown is false and stepping down is blocked
		expect(loadSettings(ines).canStepDown).toBe(false);
		expect(auth.stepDownCampaignGm(tide.id, ines.id)).toEqual({
			ok: false,
			message: 'The sole GM cannot step down to player.'
		});
		const soleCookies = makeCookies();
		const soleAttempt = await settingsActions.stepDown({
			params: { campaign: 'ninefold-tide' },
			locals: { viewer: ines },
			cookies: soleCookies
		} as unknown as Parameters<typeof settingsActions.stepDown>[0]);
		expect(soleAttempt).toMatchObject({
			status: 400,
			data: { memberError: 'The sole GM cannot step down to player.' }
		});
		expect(soleCookies.get(auth.STEPPED_DOWN_COOKIE)).toBeUndefined();
		expect(camp('ninefold-tide').members.find((m) => m.userId === ines.id)?.role).toBe('gm');

		// Non-GM player and unauthenticated requests cannot invoke stepDown
		await expect(
			settingsActions.stepDown({
				params: { campaign: 'ninefold-tide' },
				locals: { viewer: dana }
			} as Parameters<typeof settingsActions.stepDown>[0])
		).rejects.toMatchObject({ status: 404 });

		await expect(
			settingsActions.stepDown({
				params: { campaign: 'ninefold-tide' },
				locals: { viewer: null }
			} as Parameters<typeof settingsActions.stepDown>[0])
		).rejects.toMatchObject({ status: 401 });

		// Helper rejects players, non-members, and unknown campaigns
		expect(auth.stepDownCampaignGm(tide.id, dana.id)).toEqual({
			ok: false,
			message: 'This member is already a player.'
		});
		expect(auth.stepDownCampaignGm(tide.id, sam.id)).toEqual({
			ok: false,
			message: 'Member not found in this campaign.'
		});
		expect(auth.stepDownCampaignGm('missing-campaign', ines.id)).toEqual({
			ok: false,
			message: 'Campaign not found.'
		});

		// Promote Dana to co-GM so both GMs can step down
		expect(auth.promoteCampaignMember(tide.id, dana.id)).toEqual({ ok: true, memberName: dana.name });
		expect(loadSettings(ines).canStepDown).toBe(true);
		expect(loadSettings(dana).canStepDown).toBe(true);

		// Ines steps down to player via campaign settings and is redirected to the campaign dashboard
		const stepDownCookies = makeCookies();
		let stepDownRedirect: unknown;
		try {
			await settingsActions.stepDown({
				params: { campaign: 'ninefold-tide' },
				locals: { viewer: ines },
				cookies: stepDownCookies
			} as unknown as Parameters<typeof settingsActions.stepDown>[0]);
		} catch (e) {
			stepDownRedirect = e;
		}
		expect(stepDownRedirect).toMatchObject({ status: 303, location: '/c/ninefold-tide' });
		expect(stepDownCookies.get(auth.STEPPED_DOWN_COOKIE)).toBe('The Ninefold Tide');

		// Landing on the campaign dashboard consumes the one-time confirmation notice
		const afterStepDownLayout = campaignLayoutLoad({
			params: { campaign: 'ninefold-tide' },
			locals: { viewer: ines },
			cookies: stepDownCookies
		} as unknown as Parameters<typeof campaignLayoutLoad>[0]);
		expect(afterStepDownLayout.role).toBe('player');
		expect(afterStepDownLayout.steppedDownCampaign).toBe('The Ninefold Tide');
		expect(stepDownCookies.get(auth.STEPPED_DOWN_COOKIE)).toBeUndefined();

		// Refreshing the dashboard does not show the banner again
		const reloadAfterStepDown = campaignLayoutLoad({
			params: { campaign: 'ninefold-tide' },
			locals: { viewer: ines },
			cookies: stepDownCookies
		} as unknown as Parameters<typeof campaignLayoutLoad>[0]);
		expect(reloadAfterStepDown.steppedDownCampaign).toBeNull();

		// Ines remains a campaign member as a player: keeps shared access & bookmarks, loses GM access
		const updatedTide = camp('ninefold-tide');
		expect(updatedTide.members.find((m) => m.userId === ines.id)?.role).toBe('player');
		expect(campaignsFor(db(), ines).map((c) => c.slug)).toContain('ninefold-tide');
		expect(canView(ines, updatedTide, mags)).toBe(true);
		expect(canView(ines, updatedTide, vault)).toBe(false);
		expect(gmNoteFor(db(), ines, updatedTide, mags)).toBeNull();
		expect(db().bookmarks.some((b) => b.campaignId === tide.id && b.userId === ines.id && b.entryId === mags.id)).toBe(true);
		expect(() => loadSettings(ines)).toThrow();

		// Dana is now the sole remaining GM: canStepDown flips to false and stepping down is blocked
		expect(loadSettings(dana).canStepDown).toBe(false);
		const lastGmCookies = makeCookies();
		const lastGmAttempt = await settingsActions.stepDown({
			params: { campaign: 'ninefold-tide' },
			locals: { viewer: dana },
			cookies: lastGmCookies
		} as unknown as Parameters<typeof settingsActions.stepDown>[0]);
		expect(lastGmAttempt).toMatchObject({
			status: 400,
			data: { memberError: 'The sole GM cannot step down to player.' }
		});
		expect(lastGmCookies.get(auth.STEPPED_DOWN_COOKIE)).toBeUndefined();
		expect(camp('ninefold-tide').members.find((m) => m.userId === dana.id)?.role).toBe('gm');
	});
});
