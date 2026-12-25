import type { LedgerData } from '#lib/types';
import { actorLabel } from './permissions';
import { avatarFor } from '../avatars';

/** The newest audit events first, for Campaign Settings → Accounts & Roles → Audit Log. */
export function auditRows(data: LedgerData, limit = 100) {
	const nameOf = (id: string | null) => {
		const u = id ? data.users.find((x) => x.id === id) : undefined;
		return u ? u.name || u.handle : 'Deleted account';
	};
	return (data.auditLog ?? [])
		.slice(-limit)
		.reverse()
		.map((a) => ({
			id: a.id,
			at: a.at,
			action: a.action,
			// "Display Name (Role)" as they were when it happened; null actor = System
			actor: a.actorId ? actorLabel(a.actorName ?? nameOf(a.actorId), a.actorRole) : 'System',
			actorAvatar: a.actorId ? avatarFor(data, a.actorId, a.actorName ?? nameOf(a.actorId)) : null,
			target: a.targetId ? (a.targetName ?? nameOf(a.targetId)) : '',
			detail: a.detail,
			ip: a.ip
		}));
}
