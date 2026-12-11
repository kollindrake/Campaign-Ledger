import { describe, expect, it } from 'vitest';
import { mapPinUrl } from './url';

describe('mapPinUrl', () => {
	it('adds map and pin params when opening a pin on a bare maps URL', () => {
		const url = new URL('http://localhost/c/ninefold-tide/maps');
		const next = mapPinUrl(url, 'map-1', 'pin-a');
		expect(next?.href).toBe('http://localhost/c/ninefold-tide/maps?map=map-1&pin=pin-a');
	});

	it('updates the pin param when switching to another pin', () => {
		const url = new URL('http://localhost/c/ninefold-tide/maps?map=map-1&pin=pin-a');
		const next = mapPinUrl(url, 'map-1', 'pin-b');
		expect(next?.href).toBe('http://localhost/c/ninefold-tide/maps?map=map-1&pin=pin-b');
	});

	it('returns null when the URL already matches the open pin and map', () => {
		const url = new URL('http://localhost/c/ninefold-tide/maps?map=map-1&pin=pin-a');
		expect(mapPinUrl(url, 'map-1', 'pin-a')).toBeNull();
	});

	it('removes the pin param when closing a pin while keeping the map param', () => {
		const url = new URL('http://localhost/c/ninefold-tide/maps?map=map-1&pin=pin-a');
		const next = mapPinUrl(url, 'map-1', null);
		expect(next?.href).toBe('http://localhost/c/ninefold-tide/maps?map=map-1');
	});

	it('returns null when closing a pin if no pin param is present', () => {
		const url = new URL('http://localhost/c/ninefold-tide/maps?map=map-1');
		expect(mapPinUrl(url, 'map-1', null)).toBeNull();
	});

	it('preserves unrelated query params and hash fragments', () => {
		const url = new URL('http://localhost/c/ninefold-tide/maps?map=map-1&foo=bar#top');
		const opened = mapPinUrl(url, 'map-1', 'pin-a');
		expect(opened?.href).toBe('http://localhost/c/ninefold-tide/maps?map=map-1&foo=bar&pin=pin-a#top');

		const closed = mapPinUrl(opened!, 'map-1', null);
		expect(closed?.href).toBe('http://localhost/c/ninefold-tide/maps?map=map-1&foo=bar#top');
	});
});
