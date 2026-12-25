// In-memory rate limiting for invitation links and first-account setup, which
// are not password guessing (invitation tokens have 256 bits): it only caps
// request volume per address. Sign-in, two-factor codes and password
// confirmations use the persistent, progressive limits in ./throttle.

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
	/** every sign-in attempt from one address (volume cap on top of ./throttle) */
	loginIp: new RateLimiter(60, MIN15),
	/** opening or submitting invitation and reset links, per address */
	invite: new RateLimiter(30, MIN15),
	/** first-account setup submissions, per address */
	setup: new RateLimiter(10, MIN15)
};

export { waitMessage } from './throttle';
