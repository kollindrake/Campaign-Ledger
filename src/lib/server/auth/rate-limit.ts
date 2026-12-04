// In-memory rate limiting for sign-in, invitation links and administrator
// setup. One web process owns the ledger (see #lib/server/store), so memory
// is the right place; limits reset on restart, which is acceptable for
// throttling guesses. Fixed windows per key.

interface Bucket {
	count: number;
	resetAt: number;
}

export class RateLimiter {
	private buckets = new Map<string, Bucket>();
	constructor(
		readonly limit: number,
		readonly windowMs: number
	) {}

	/** Count one attempt. Returns seconds to wait when over the limit, else 0. */
	hit(key: string, now = Date.now()): number {
		this.sweep(now);
		let b = this.buckets.get(key);
		if (!b || b.resetAt <= now) {
			b = { count: 0, resetAt: now + this.windowMs };
			this.buckets.set(key, b);
		}
		b.count++;
		return b.count > this.limit ? Math.ceil((b.resetAt - now) / 1000) : 0;
	}

	/** Seconds until allowed again without counting an attempt. */
	blocked(key: string, now = Date.now()): number {
		const b = this.buckets.get(key);
		return b && b.resetAt > now && b.count >= this.limit ? Math.ceil((b.resetAt - now) / 1000) : 0;
	}

	reset(key: string) {
		this.buckets.delete(key);
	}

	private lastSweep = 0;
	private sweep(now: number) {
		if (now - this.lastSweep < 60_000) return;
		this.lastSweep = now;
		for (const [k, b] of this.buckets) if (b.resetAt <= now) this.buckets.delete(k);
	}
}

const MIN15 = 15 * 60_000;

export const limits = {
	/** every sign-in attempt from one address */
	loginIp: new RateLimiter(30, MIN15),
	/** failed sign-ins for one username, from anywhere */
	loginAccount: new RateLimiter(8, MIN15),
	/** opening or submitting invitation and reset links, per address */
	invite: new RateLimiter(30, MIN15),
	/** administrator setup submissions, per address */
	setup: new RateLimiter(10, MIN15)
};

export function waitMessage(seconds: number): string {
	const m = Math.ceil(seconds / 60);
	return `Too many attempts. Try again in ${m} minute${m === 1 ? '' : 's'}.`;
}
