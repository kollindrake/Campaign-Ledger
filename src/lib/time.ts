export function timeAgo(iso: string, now = Date.now()): string {
	const s = Math.max(0, Math.round((now - Date.parse(iso)) / 1000));
	if (s < 60) return 'just now';
	const m = Math.round(s / 60);
	if (m < 60) return `${m} min ago`;
	const h = Math.round(m / 60);
	if (h < 24) return `${h} hour${h === 1 ? '' : 's'} ago`;
	const d = Math.round(h / 24);
	if (d < 30) return `${d} day${d === 1 ? '' : 's'} ago`;
	const mo = Math.round(d / 30);
	return `${mo} month${mo === 1 ? '' : 's'} ago`;
}

export function formatDate(isoDate: string): string {
	const [y, m, d] = isoDate.split('T')[0].split('-').map(Number);
	return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
}

export function timeUntil(iso: string, now = Date.now()): string {
	const m = Math.max(0, Math.round((Date.parse(iso) - now) / 60000));
	if (m < 1) return 'in under a minute';
	if (m < 60) return `in ${m} min`;
	const h = Math.round(m / 60);
	if (h < 48) return `in ${h} hour${h === 1 ? '' : 's'}`;
	const d = Math.round(h / 24);
	return `in ${d} days`;
}

/** Absolute time for a title attribute, e.g. "1 Dec 2026, 04:21". */
export function exactTime(iso: string): string {
	return new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}
