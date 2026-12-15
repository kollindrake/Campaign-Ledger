import { describe, expect, it } from 'vitest';
import { APP_NAME } from './branding';

describe('application branding', () => {
	it('names the application', () => {
		expect(APP_NAME).toBe('Campaign Ledger');
	});
});
