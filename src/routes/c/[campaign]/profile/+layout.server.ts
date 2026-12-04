import { campaignContext } from '#lib/server/context';
import { ROLE_LABEL, systemRoleOf } from '#lib/server/auth/permissions';
import { avatarSrc } from '#lib/server/avatars';

// Your account: Profile, Security, Sessions and Preferences. Every tab works
// only on the signed-in account itself; there is no account id in any URL
// or form.
export const load = ({ params, locals }) => {
	const { campaign } = campaignContext(params.campaign, locals.viewer);
	const u = locals.viewer;
	return {
		account: { id: u.id, name: u.name?.trim() || u.handle, username: u.handle, roleLabel: ROLE_LABEL[systemRoleOf(u)], src: avatarSrc(u) },
		campaignName: campaign.name
	};
};
