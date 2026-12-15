import { error, json } from '@sveltejs/kit';
import { duplicateIdentifierMessage, readIdentifier, suggestIdentifier, uniqueIdentifier } from '#lib/identifier';
import { campaignContext } from '#lib/server/context';
import { identifierTaken } from '#lib/server/identifiers';
import { isGm } from '#lib/server/relations';

// The entry editor's live check of a unique identifier (GMs only; saving
// checks again). ?i= the identifier typed: tidied, and whether another entry
// in the world uses it. ?name= with no ?i=: the free identifier suggested for
// that name. ?except= the entry being edited.
export const GET = ({ params, locals, url }) => {
	const { data, campaign, viewer } = campaignContext(params.campaign, locals.viewer);
	if (!isGm(campaign, viewer)) error(404, 'Not found');
	const except = url.searchParams.get('except') || undefined;
	const raw = (url.searchParams.get('i') ?? '').slice(0, 200);
	const taken = (x: string) => identifierTaken(data, campaign.worldId, x, except);
	const headers = { 'cache-control': 'private, no-store' };
	if (!raw.trim()) {
		const name = (url.searchParams.get('name') ?? '').slice(0, 200);
		return json(
			{
				identifier: name.trim() ? uniqueIdentifier(suggestIdentifier(name), taken) : '',
				taken: false,
				message: null
			},
			{ headers }
		);
	}
	const s = readIdentifier(raw);
	if (typeof s !== 'string') return json({ identifier: '', taken: false, message: s.error }, { headers });
	const t = taken(s);
	return json(
		{
			identifier: s,
			taken: t,
			message: t ? duplicateIdentifierMessage(s) : null
		},
		{ headers }
	);
};
