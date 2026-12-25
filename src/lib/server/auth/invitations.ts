import type { Invitation, InvitationPurpose, LedgerData, User } from '#lib/types';
import { db } from '../store';
import { ensureAuthTables } from './accounts';
import { securityPolicy } from './policy';
import { statusOf } from './permissions';
import { hashToken, newId, newToken, sameHash, tokenShape } from './tokens';

// Invitation and password-reset links: /invite/<token>.
//
// - 256-bit random token, only its SHA-256 stored (Invitation.tokenHash).
// - Single use: redeeming sets usedAt; a used link never works again.
// - Revocable: revokedAt. Regenerating revokes every open link of the account
//   first, so only the newest link works.
// - Expiring: expiresAt, from INVITE_EXPIRY_HOURS or the choice of whoever makes it.
// The link is shown to whoever made it once, when it's made. It can't be
// shown again because it isn't stored; regenerate to get a new one.

export const isOpen = (i: Invitation, now = Date.now()) => !i.usedAt && !i.revokedAt && Date.parse(i.expiresAt) > now;

/** The account's current open link, if any. */
export function openInvitation(data: LedgerData, userId: string, now = Date.now()): Invitation | null {
	return (data.invitations ?? []).filter((i) => i.userId === userId && isOpen(i, now)).at(-1) ?? null;
}

/** Inside a mutate: revoke the account's open links. Returns how many. */
export function revokeInvitations(data: LedgerData, userId: string, now = Date.now()): number {
	ensureAuthTables(data);
	let n = 0;
	for (const i of data.invitations) {
		if (i.userId === userId && isOpen(i, now)) {
			i.revokedAt = new Date(now).toISOString();
			n++;
		}
	}
	return n;
}

/** Inside a mutate: a new link for the account (earlier open ones are revoked). Returns the token, to be shown once. */
export function issueInvitation(
	data: LedgerData,
	user: User,
	opts: { purpose: InvitationPurpose; hours?: number; actor: User | null },
	now = Date.now()
): { token: string; invitation: Invitation } {
	ensureAuthTables(data);
	revokeInvitations(data, user.id, now);
	const token = newToken();
	const pol = securityPolicy(data);
	const hours = opts.hours ?? (opts.purpose === 'reset' ? pol.resetHours : pol.inviteHours);
	const invitation: Invitation = {
		id: newId('inv'),
		userId: user.id,
		purpose: opts.purpose,
		tokenHash: hashToken(token),
		createdAt: new Date(now).toISOString(),
		createdBy: opts.actor?.id ?? null,
		expiresAt: new Date(now + hours * 3_600_000).toISOString(),
		usedAt: null,
		revokedAt: null
	};
	data.invitations.push(invitation);
	// keep the table small: closed links older than 90 days go
	const cutoff = now - 90 * 86_400_000;
	data.invitations = data.invitations.filter((i) => isOpen(i, now) || Date.parse(i.createdAt) > cutoff);
	return { token, invitation };
}

export type InviteLookup =
	| { ok: true; invitation: Invitation; user: User }
	| { ok: false; reason: 'invalid' | 'expired' | 'used' | 'revoked' | 'disabled' };

/** Find the invitation for a token from a link. Unknown and malformed tokens look the same. */
export function lookupInvitation(token: string, now = Date.now(), data: LedgerData = db()): InviteLookup {
	if (!tokenShape(token)) return { ok: false, reason: 'invalid' };
	const h = hashToken(token);
	const invitation = (data.invitations ?? []).find((i) => sameHash(i.tokenHash, h));
	if (!invitation) return { ok: false, reason: 'invalid' };
	const user = data.users.find((u) => u.id === invitation.userId);
	if (!user) return { ok: false, reason: 'invalid' };
	if (invitation.usedAt) return { ok: false, reason: 'used' };
	if (invitation.revokedAt) return { ok: false, reason: 'revoked' };
	if (Date.parse(invitation.expiresAt) <= now) return { ok: false, reason: 'expired' };
	if (statusOf(user) === 'disabled') return { ok: false, reason: 'disabled' };
	if (invitation.purpose === 'activate' && statusOf(user) !== 'pending') return { ok: false, reason: 'used' };
	return { ok: true, invitation, user };
}

export const INVITE_PROBLEM: Record<Exclude<InviteLookup, { ok: true }>['reason'], string> = {
	invalid: "This link isn't valid. Check that you copied all of it, or ask a campaign administrator for a new one.",
	expired: 'This link has expired. Ask a campaign administrator for a new one.',
	used: 'This link has already been used. Sign in, or ask a campaign administrator for a new link.',
	revoked: 'This link was withdrawn. Ask a campaign administrator for a new one.',
	disabled: 'This account is disabled. Contact a campaign administrator.'
};
