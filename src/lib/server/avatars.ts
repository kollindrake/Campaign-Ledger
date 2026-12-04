import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { LedgerData, StoredAvatar, User } from '#lib/types';
import { avatarVersion, defaultAvatarPrefs, normalizeAvatarPrefs, type AvatarPrefs } from '#lib/avatar/generate';
import { uploadsDir } from './store';

// Account avatars. Every account has one: generated art seeded by its id
// (see #lib/avatar/generate), or an image the account holder uploaded. The
// preferences live on the user doc, so the JSON file and PostgreSQL
// (users.doc) both keep them with no extra table; uploaded images go in the
// uploads folder next to banner images, named by content hash.
//
// Avatars belong to accounts. Character portraits are separate (#lib/art).

/** What a page needs to show someone's avatar. */
export interface AvatarRef {
	/** account id (also the seed of the generated art) */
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

/** The account's generated-art preferences (its defaults when it never changed them). */
export function avatarPrefsOf(user: Pick<User, 'id' | 'avatar'>): AvatarPrefs {
	return normalizeAvatarPrefs(user.avatar, user.id);
}

/** The original generated avatar, as stored for a new or reset account. */
export function defaultStoredAvatar(userId: string): StoredAvatar {
	return { ...defaultAvatarPrefs(userId), image: null };
}

/** Give an account its stored default avatar if it has none yet. */
export function ensureAvatar(user: User): User {
	if (!user.avatar) user.avatar = defaultStoredAvatar(user.id);
	return user;
}

export function avatarSrc(user: Pick<User, 'id' | 'name' | 'handle' | 'avatar'>): string {
	const image = user.avatar?.image;
	if (image && FILE_RE.test(image)) return `/avatars/img/${image}`;
	const name = user.name?.trim() || user.handle || '';
	return `/avatars/u/${encodeURIComponent(user.id)}.svg?v=${avatarVersion(user.id, name, avatarPrefsOf(user))}`;
}

/** The avatar for an account id. A deleted account keeps its original generated art, under the given name. */
export function avatarFor(data: LedgerData, id: string | null | undefined, fallbackName = 'Deleted account'): AvatarRef {
	const user = id ? data.users.find((u) => u.id === id) : undefined;
	if (user) return { id: user.id, name: user.name?.trim() || user.handle, src: avatarSrc(user) };
	const seed = id || 'system';
	// the name is only used for initials, should this account's default style be Monogram
	return { id: seed, name: fallbackName, src: `${avatarSrc({ id: seed, name: fallbackName, handle: '', avatar: null })}&name=${encodeURIComponent(fallbackName)}` };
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

/** v11 -> v12: every existing account gets its generated default avatar stored. */
export function avatarsUpgrade<T extends Record<string, unknown> & { version: number }>(d: T): T {
	const users = ((d.users as User[] | undefined) ?? []).map((u) => (u.avatar ? u : { ...u, avatar: defaultStoredAvatar(u.id) }));
	return { ...d, version: 12, users };
}
