import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { LedgerData, StoredAvatar, User } from '#lib/types';
import { IDENTICON_STYLE_VERSION } from './identicon-avatar';
import { uploadsDir } from './store';

// Account avatars. Every account has one: a DiceBear identicon drawn from the seed
// stored on its avatar (see ./identicon-avatar), or an image the account holder
// uploaded on their profile page. Both live on the user doc, so the JSON file
// and PostgreSQL (users.doc) keep them with no extra table; uploaded images go
// in the uploads folder next to banner images, named by content hash.
//
// The seed is three random digits, the username at the time, and three more
// digits (482kollin917). It is made when the account's first avatar is, and
// again whenever its owner presses "Generate new profile picture"; renaming
// the account later keeps the identicon. Data v16 gave every existing account one.
//
// Accounts saved before the seeded avatars may still carry the old generated-art
// fields (style, palette, colour, initials, variant). Nothing reads them any
// more; they are dropped the next time the account's avatar is saved.
//
// Avatars belong to accounts. Character portraits are separate (#lib/art).

/** What a page needs to show someone's avatar. */
export interface AvatarRef {
	/** account id */
	id: string;
	name: string;
	src: string;
}

export const MAX_AVATAR_BYTES = 2 * 1024 * 1024;

const SIGNATURES: { ext: string; type: string; test: (b: Buffer) => boolean }[] = [
	{ ext: 'png', type: 'image/png', test: (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
	{ ext: 'jpg', type: 'image/jpeg', test: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
	{ ext: 'gif', type: 'image/gif', test: (b) => ['GIF87a', 'GIF89a'].includes(b.subarray(0, 6).toString('latin1')) },
	{ ext: 'webp', type: 'image/webp', test: (b) => b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP' }
];
const TYPES: Record<string, string> = Object.fromEntries(SIGNATURES.map((s) => [s.ext, s.type]));
const FILE_RE = /^[a-f0-9]{32}\.(png|jpg|gif|webp)$/;

const avatarDir = () => path.join(uploadsDir(), 'avatars');

const digits = () => String(crypto.randomInt(0, 1000)).padStart(3, '0');

/** A new identicon seed for a username: ###username###, each # a random digit. */
export function newAvatarSeed(handle: string): string {
	return `${digits()}${handle}${digits()}`;
}

/** A fresh stored avatar: a new identicon, no upload. */
export function defaultStoredAvatar(handle: string): StoredAvatar {
	return { image: null, seed: newAvatarSeed(handle) };
}

/** Give an account an identicon seed (and a stored avatar) if it has none yet. Keeps an uploaded image. */
export function ensureAvatar(user: User): User {
	if (!user.avatar) user.avatar = defaultStoredAvatar(user.handle);
	else if (!user.avatar.seed) user.avatar = { ...user.avatar, seed: newAvatarSeed(user.handle) };
	return user;
}

type SeedSource = Pick<User, 'id' | 'handle'> & { avatar?: Pick<StoredAvatar, 'seed'> | null };

/** The identicon's seed: the stored one, else the username, else the account id (a deleted account). */
export const avatarSeed = (user: SeedSource) => user.avatar?.seed || user.handle || user.id;

/** Fingerprint for the identicon URL, so it can be cached for good and still change with the seed or style. */
const identiconVersion = (seed: string) => crypto.createHash('sha1').update(`${IDENTICON_STYLE_VERSION}\n${seed}`).digest('hex').slice(0, 12);

/** The account's identicon avatar URL, whether or not it uploaded an image. */
export function identiconSrc(user: SeedSource): string {
	return `/avatars/u/${encodeURIComponent(user.id)}.svg?v=${identiconVersion(avatarSeed(user))}`;
}

export function avatarSrc(user: Pick<User, 'id' | 'handle' | 'avatar'>): string {
	const image = user.avatar?.image;
	if (image && FILE_RE.test(image)) return `/avatars/img/${image}`;
	return identiconSrc(user);
}

/** The avatar for an account id. A deleted account gets an identicon seeded by its old id, under the given name. */
export function avatarFor(data: LedgerData, id: string | null | undefined, fallbackName = 'Deleted account'): AvatarRef {
	const user = id ? data.users.find((u) => u.id === id) : undefined;
	if (user) return { id: user.id, name: user.name?.trim() || user.handle, src: avatarSrc(user) };
	const seed = id || 'system';
	return { id: seed, name: fallbackName, src: identiconSrc({ id: seed, handle: '' }) };
}

// ---------- uploaded images ----------

/** Validate and store an uploaded profile image. The type comes from the bytes, never the file name; SVG is refused. */
export function saveAvatarImage(bytes: Buffer): { file: string } | { error: string } {
	if (!bytes.length) return { error: 'Choose an image file.' };
	if (bytes.length > MAX_AVATAR_BYTES) return { error: 'Profile images can be up to 2 MB.' };
	const kind = SIGNATURES.find((s) => s.test(bytes));
	if (!kind) return { error: 'Use a PNG, JPEG, WebP or GIF image.' };
	const file = `${crypto.createHash('sha256').update(bytes).digest('hex').slice(0, 32)}.${kind.ext}`;
	fs.mkdirSync(avatarDir(), { recursive: true });
	fs.writeFileSync(path.join(avatarDir(), file), bytes);
	return { file };
}

export function readAvatarImage(file: string): { bytes: Buffer; type: string } | null {
	const m = FILE_RE.exec(file);
	if (!m) return null;
	try {
		return { bytes: fs.readFileSync(path.join(avatarDir(), file)), type: TYPES[m[1]] };
	} catch {
		return null;
	}
}

/** Delete an uploaded image once no account uses it (files are content hashes, so two accounts can share one). */
export function releaseAvatarImage(data: LedgerData, file: string | null | undefined) {
	if (!file || !FILE_RE.test(file) || data.users.some((u) => u.avatar?.image === file)) return;
	try {
		fs.unlinkSync(path.join(avatarDir(), file));
	} catch {
		// already gone
	}
}

// ---------- data version 12 ----------

/** v11 -> v12: every existing account gets a stored avatar (no upload). */
export function avatarsUpgrade<T extends Record<string, unknown> & { version: number }>(d: T): T {
	const users = ((d.users as User[] | undefined) ?? []).map((u) => (u.avatar ? u : { ...u, avatar: { image: null } }));
	return { ...d, version: 12, users };
}

// ---------- data version 16 ----------

/** v15 -> v16 (when the robots replaced the planets; the same seeds now draw identicons). Every account without a seed gets a new ###username### one; uploads are kept. */
export function avatarSeedsUpgrade<T extends Record<string, unknown> & { version: number }>(d: T): T {
	const users = ((d.users as User[] | undefined) ?? []).map((u) => (u.avatar?.seed ? u : ensureAvatar({ ...u })));
	return { ...d, version: 16, users };
}
