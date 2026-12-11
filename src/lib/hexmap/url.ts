/**
 * Return an updated map URL with the `pin` query parameter synced to the open pin,
 * or `null` if the URL already matches.
 */
export function mapPinUrl(current: Pick<URL, 'href'>, mapId: string, pinId: string | null): URL | null {
	const next = new URL(current.href);
	if (pinId) {
		next.searchParams.set('map', mapId);
		next.searchParams.set('pin', pinId);
	} else {
		if (!next.searchParams.has('pin')) return null;
		next.searchParams.delete('pin');
	}
	return next.href === current.href ? null : next;
}
