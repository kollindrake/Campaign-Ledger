import type { User } from '#lib/types';

declare global {
	namespace App {
		interface Locals {
			/** Who the request reads as: the signed-in account, or a member of nothing when signed out. */
			viewer: User;
			/** The signed-in account (active), or null. */
			user: User | null;
			/** sha256 id of the current session, or null. */
			sessionId: string | null;
		}
	}
}

export {};
