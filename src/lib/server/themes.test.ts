import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { defaultTheme } from '#lib/theme';
import { exportTheme, importTheme } from '#lib/theme-file';
import type { LedgerData } from '#lib/types';
import { createSeed } from './seed';
import { encodeIco } from './images/ico';
import { __setData } from './store';
import { discardDraft, draftFor, editorState, publish, publishedTheme, readBannerUpload, restorePrevious, saveBannerUpload, saveDraft, saveFaviconUpload, stylesheetFor } from './themes';

let data: LedgerData;
const ines = { id: 'u-ines', name: 'Inés Calder', handle: 'ines' };
const other = { id: 'u-x', name: 'Co-GM', handle: 'x' };
const GP = 'c-glass-prairie';
const LS = 'c-long-spring';

beforeEach(() => {
	data = createSeed(Date.parse('2026-12-01T00:00:00Z'));
	__setData(data);
});
afterEach(() => __setData(null));

const themed = () => {
	const t = defaultTheme();
	t.banner.source = 'cover';
	t.type.headingFont = 'cinzel';
	t.colors.background = '#1b1714';
	t.customCss = '.ledger-card { border-style: dashed }';
	return t;
};

describe('campaign themes', () => {
	it('drafts are private to the editor and do not change the published theme', () => {
		saveDraft(GP, ines, themed());
		expect(draftFor(data, GP, ines.id)?.type.headingFont).toBe('cinzel');
		expect(draftFor(data, GP, other.id)).toBeNull();
		expect(publishedTheme(data, GP)).toEqual(defaultTheme());
		discardDraft(GP, ines);
		expect(draftFor(data, GP, ines.id)).toBeNull();
	});
	it('publishing affects only that campaign and keeps the previous version', () => {
		publish(GP, ines, themed());
		expect(publishedTheme(data, GP).type.headingFont).toBe('cinzel');
		expect(publishedTheme(data, LS)).toEqual(defaultTheme());
		expect(editorState(data, GP, ines.id).history).toHaveLength(1);
		const css = stylesheetFor(GP, '#9a4a1f', publishedTheme(data, GP)).css;
		expect(css).toContain('[data-ledger-theme="c-glass-prairie"] .ledger-card');
		expect(css).toContain('--paper:#1b1714');
		expect(stylesheetFor(LS, '#1f6a85', publishedTheme(data, LS)).css).not.toContain('--paper');
	});
	it('restore previous brings back the earlier version, reversibly', () => {
		publish(GP, ines, themed());
		const second = themed();
		second.colors.background = '#ffffff';
		publish(GP, ines, second);
		expect(restorePrevious(GP, ines)).toBe(true);
		expect(publishedTheme(data, GP).colors.background).toBe('#1b1714');
		expect(restorePrevious(GP, ines)).toBe(true);
		expect(publishedTheme(data, GP).colors.background).toBe('#ffffff');
	});
	it('the first publish can be undone back to the Ledger default', () => {
		publish(GP, ines, themed());
		restorePrevious(GP, ines);
		expect(publishedTheme(data, GP)).toEqual(defaultTheme());
	});
	it('the sidebar cover is its own setting, goes through draft and publish, and drops bad values', () => {
		const image = 'a'.repeat(32) + '.webp';
		const t = themed();
		t.sidebar = { image, focusX: 20, focusY: 80 };
		saveDraft(GP, ines, t);
		expect(draftFor(data, GP, ines.id)?.sidebar.image).toBe(image);
		expect(publishedTheme(data, GP).sidebar.image).toBeNull();
		publish(GP, ines, t);
		expect(publishedTheme(data, GP).sidebar).toEqual({ image, focusX: 20, focusY: 80 });
		expect(publishedTheme(data, GP).banner).toEqual(t.banner);
		publish(GP, ines, { ...t, sidebar: { image: '../x.png', focusX: 900, focusY: 'x' } });
		expect(publishedTheme(data, GP).sidebar).toEqual({ image: null, focusX: 100, focusY: 50 });
	});
	it('themes saved before the sidebar cover existed show the default', () => {
		publish(GP, ines, themed());
		delete (data.themes.find((r) => r.campaignId === GP)!.published!.theme as Partial<ReturnType<typeof defaultTheme>>).sidebar;
		expect(publishedTheme(data, GP).sidebar).toEqual(defaultTheme().sidebar);
	});
	it('theme files leave the sidebar cover out, and importing keeps the current one', () => {
		const t = themed();
		t.sidebar = { image: 'a'.repeat(32) + '.png', focusX: 10, focusY: 20 };
		const file = exportTheme(t, 'x');
		expect(file).not.toContain('a'.repeat(32));
		const back = importTheme(file, t);
		expect('theme' in back && back.theme.sidebar).toEqual(t.sidebar);
	});
	it('banner uploads are checked by content, not by name', () => {
		expect(saveBannerUpload(GP, Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'))).toEqual({ error: 'Use a PNG, JPEG, WebP or GIF image.' });
		expect(saveBannerUpload(GP, Buffer.alloc(6 * 1024 * 1024, 0xff))).toEqual({ error: 'Images can be up to 5 MB.' });
	});
	it('the site icon accepts ICO files, which banners refuse, and keeps the choice through publish', () => {
		const ico = encodeIco([{ size: 16, rgba: Buffer.alloc(16 * 16 * 4, 200) }]);
		expect(saveBannerUpload(GP, ico)).toEqual({ error: 'Use a PNG, JPEG, WebP or GIF image.' });
		// a header with nothing sound behind it is refused
		expect(saveFaviconUpload(GP, Buffer.concat([Buffer.from([0, 0, 1, 0, 1, 0]), Buffer.alloc(40, 7)]))).toEqual({ error: 'This ICO file is damaged or incomplete.' });
		const saved = saveFaviconUpload(GP, ico);
		if (!('file' in saved)) throw new Error(saved.error);
		expect(saved.file).toMatch(/\.ico$/);
		expect(readBannerUpload(GP, saved.file)?.type).toBe('image/x-icon');
		expect(saveFaviconUpload(GP, Buffer.alloc(2 * 1024 * 1024, 0xff))).toEqual({ error: 'ICO files can be up to 1 MB.' });
		publish(GP, ines, { ...defaultTheme(), banner: { ...defaultTheme().banner, favicon: saved.file } });
		expect(publishedTheme(data, GP).banner.favicon).toBe(saved.file);
		publish(GP, ines, { ...defaultTheme(), banner: { ...defaultTheme().banner, favicon: '../x.ico' } });
		expect(publishedTheme(data, GP).banner.favicon).toBeNull();
	});
});
