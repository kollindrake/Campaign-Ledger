import type { User } from '#lib/types';

declare global {
	namespace App {
		interface Locals {
			viewer: User | null;
		}
	}
}

export {};
