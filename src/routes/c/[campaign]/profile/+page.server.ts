import { fail } from '@sveltejs/kit';
import type { RequestEvent } from '@sveltejs/kit';
import { campaignContext } from '#lib/server/context';
import { mutate } from '#lib/server/store';
import { audit, normName } from '#lib/server/auth/accounts';
import { accountLabel } from '#lib/server/auth/permissions';
import { clientIp } from '#lib/server/auth/request';
import { avatarSrc, MAX_AVATAR_BYTES, newAvatarSeed, releaseAvatarImage, identiconSrc, saveAvatarImage } from '#lib/server/avatars';

// Your profile: every signed-in account manages its own avatar here,
// whatever its role. The avatar is a DiceBear identicon drawn from a seed of
// random digits around the username; "Generate new profile picture" makes a
// new seed, and you can upload your own picture instead (or remove it again).
// Only ever the viewer's own account: there is no user id
// in the URL or the form to point it anywhere else. Uploading an image is
// written to the audit log (whoever has View Audit Log can see who uploaded what, and when).

export const load = ({ params, locals }) => {
	const { data, campaign } = campaignContext(params.campaign, locals.viewer);
	const u = locals.viewer;
	return {
		campaign: { name: campaign.name },
		me: {
			id: u.id,
			name: u.name?.trim() || u.handle,
			username: u.handle,
			roleLabel: accountLabel(data, u),
			src: avatarSrc(u),
			identicon: identiconSrc(u),
			image: u.avatar?.image ? `/avatars/img/${u.avatar.image}` : null
		},
		maxBytes: MAX_AVATAR_BYTES
	};
};

function begin(event: RequestEvent) {
	campaignContext(event.params.campaign!, event.locals.viewer);
	return { me: event.locals.viewer, ip: clientIp(event) };
}

export const actions = {
	/** Change your own display name. */
	name: async (event) => {
		const { me, ip } = begin(event);
		const form = await event.request.formData();
		const name = normName(form.get('name'));
		if (!name) return fail(400, { nameError: 'Enter a display name.', nameValue: name });
		if (name.length > 80) return fail(400, { nameError: 'Use at most 80 characters.', nameValue: name });
		const changed = mutate((data) => {
			const u = data.users.find((x) => x.id === me.id);
			if (!u || u.name === name) return false;
			const before = u.name;
			u.name = name;
			audit(data, { actor: u, action: 'account.updated', target: u, detail: `display name "${before}" → "${name}" (own account)`, ip });
			return true;
		});
		return { saved: changed ? 'Display name saved.' : 'Nothing changed.' };
	},

	/** Upload a custom profile image (PNG, JPEG, WebP or GIF, up to 2 MB). */
	upload: async (event) => {
		const { me, ip } = begin(event);
		const form = await event.request.formData();
		const file = form.get('image');
		if (!(file instanceof File) || !file.size) return fail(400, { error: 'Choose an image file.' });
		if (file.size > MAX_AVATAR_BYTES) return fail(400, { error: 'Profile images can be up to 2 MB.' });
		const res = saveAvatarImage(Buffer.from(await file.arrayBuffer()));
		if ('error' in res) return fail(400, { error: res.error });
		mutate((data) => {
			const u = data.users.find((x) => x.id === me.id);
			if (!u) return;
			const old = u.avatar?.image ?? null;
			u.avatar = { image: res.file, seed: u.avatar?.seed || newAvatarSeed(u.handle), updatedAt: new Date().toISOString() };
			if (old && old !== res.file) releaseAvatarImage(data, old);
			audit(data, { actor: u, action: 'profile.image', target: u, ip });
		});
		return { saved: 'Profile image uploaded.' };
	},

	/** Remove the uploaded picture: back to the identicon. */
	reset: async (event) => {
		const { me } = begin(event);
		mutate((data) => {
			const u = data.users.find((x) => x.id === me.id);
			if (!u) return;
			const old = u.avatar?.image ?? null;
			u.avatar = { image: null, seed: u.avatar?.seed || newAvatarSeed(u.handle), updatedAt: new Date().toISOString() };
			releaseAvatarImage(data, old);
		});
		return { saved: 'Uploaded picture removed. Your generated avatar is back.' };
	},

	/** Generate new profile picture: a new identicon seed (###username###) and the identicon shown again. */
	regenerate: async (event) => {
		const { me } = begin(event);
		mutate((data) => {
			const u = data.users.find((x) => x.id === me.id);
			if (!u) return;
			const old = u.avatar?.image ?? null;
			u.avatar = { image: null, seed: newAvatarSeed(u.handle), updatedAt: new Date().toISOString() };
			releaseAvatarImage(data, old);
		});
		return { saved: 'New profile picture generated.' };
	}
};
