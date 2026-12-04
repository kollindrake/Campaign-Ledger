import { fail } from '@sveltejs/kit';
import type { RequestEvent } from '@sveltejs/kit';
import { AVATAR_PALETTES, AVATAR_STYLES, defaultAvatarPrefs, normalizeAvatarPrefs } from '#lib/avatar/generate';
import { campaignContext } from '#lib/server/context';
import { mutate } from '#lib/server/store';
import { audit, normName } from '#lib/server/auth/accounts';
import { ROLE_LABEL, systemRoleOf } from '#lib/server/auth/permissions';
import { clientIp } from '#lib/server/auth/request';
import { avatarPrefsOf, avatarSrc, defaultStoredAvatar, MAX_AVATAR_BYTES, releaseAvatarImage, saveAvatarImage } from '#lib/server/avatars';

// Your profile: every signed-in account manages its own avatar here,
// whatever its role. Only ever the viewer's own account: there is no user id
// in the URL or the form to point it anywhere else. Uploading an image is
// written to the audit log (Game Masters can see who uploaded what, and when).

export const load = ({ params, locals }) => {
	const { campaign } = campaignContext(params.campaign, locals.viewer);
	const u = locals.viewer;
	return {
		campaign: { name: campaign.name },
		me: {
			id: u.id,
			name: u.name?.trim() || u.handle,
			username: u.handle,
			roleLabel: ROLE_LABEL[systemRoleOf(u)],
			src: avatarSrc(u),
			prefs: avatarPrefsOf(u),
			original: defaultAvatarPrefs(u.id),
			image: u.avatar?.image ? `/avatars/img/${u.avatar.image}` : null
		},
		styles: AVATAR_STYLES.map((s) => ({ ...s })),
		palettes: AVATAR_PALETTES.map((p) => ({ id: p.id, label: p.label, colors: [...p.colors] })),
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

	/** Save the generated-art settings (style, palette, colour, initials, variant). */
	save: async (event) => {
		const { me } = begin(event);
		const form = await event.request.formData();
		const prefs = normalizeAvatarPrefs(
			{
				style: form.get('style'),
				palette: form.get('palette'),
				color: form.get('useColor') ? form.get('color') : null,
				initials: form.get('initials'),
				showInitials: form.get('showInitials') === 'on',
				variant: Number(form.get('variant'))
			},
			me.id
		);
		// keep showing an uploaded image unless asked to switch to the generated art
		const useGenerated = form.get('useGenerated') === 'on';
		mutate((data) => {
			const u = data.users.find((x) => x.id === me.id);
			if (!u) return;
			const old = u.avatar?.image ?? null;
			u.avatar = { ...prefs, image: useGenerated ? null : old, updatedAt: new Date().toISOString() };
			if (useGenerated && old) releaseAvatarImage(data, old);
		});
		return { saved: 'Avatar saved.' };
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
			u.avatar = { ...avatarPrefsOf(u), image: res.file, updatedAt: new Date().toISOString() };
			if (old && old !== res.file) releaseAvatarImage(data, old);
			audit(data, { actor: u, action: 'profile.image', target: u, ip });
		});
		return { saved: 'Profile image uploaded.' };
	},

	/** Back to the original generated avatar: default style and palette, no colour, no upload. */
	reset: async (event) => {
		const { me } = begin(event);
		mutate((data) => {
			const u = data.users.find((x) => x.id === me.id);
			if (!u) return;
			const old = u.avatar?.image ?? null;
			u.avatar = { ...defaultStoredAvatar(u.id), updatedAt: new Date().toISOString() };
			releaseAvatarImage(data, old);
		});
		return { saved: 'Avatar reset to your original.' };
	}
};
