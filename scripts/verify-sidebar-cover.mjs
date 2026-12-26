// End-to-end check of Campaign Settings → Appearance → Branding → Sidebar cover
// image: upload (wide, portrait, white), crop preview, focal point, picking an
// uploaded image, draft and publish, reload, a missing file, restoring the
// default, contrast over a white picture, phones, and a member without Manage
// Campaign.
// Usage: start the app on a NEW data file with the demo and setup switched on, e.g.
//   LEDGER_DATA=/tmp/sc/ledger.json LEDGER_DEMO=true INITIAL_SETUP_ENABLED=true INITIAL_SETUP_TOKEN=verify-setup-code-0000 npm run dev
// then
//   BASE_URL=http://localhost:5173 UPLOAD_DIR=/tmp/sc/uploads node scripts/verify-sidebar-cover.mjs
// Needs Playwright with Chromium. Writes screenshots to ./test-results/sidebar-cover.
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const { TOTP, Secret } = require('otpauth');

const BASE = process.env.BASE_URL ?? 'http://localhost:5173';
const SETUP_CODE = process.env.INITIAL_SETUP_TOKEN ?? 'verify-setup-code-0000';
const UPLOADS = process.env.UPLOAD_DIR ?? null;
const OUT = process.env.OUT ?? 'test-results/sidebar-cover';
fs.mkdirSync(OUT, { recursive: true });

let failures = 0;
const log = (ok, msg) => {
	console.log(`${ok ? '✓' : '✗'} ${msg}`);
	if (!ok) failures++;
};
const check = async (msg, fn) => {
	try {
		log((await fn()) !== false, msg);
	} catch (e) {
		log(false, `${msg} — ${e.message.split('\n')[0]}`);
	}
};

// ---- pictures: three bands, so the visible part can be told from a pixel ----
const bands = (w, h, dir) => {
	const third = (i) => (dir === 'x' ? `x="${(w / 3) * i}" y="0" width="${w / 3}" height="${h}"` : `x="0" y="${(h / 3) * i}" width="${w}" height="${h / 3}"`);
	const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">${['#f00', '#0f0', '#00f'].map((c, i) => `<rect ${third(i)} fill="${c}"/>`).join('')}</svg>`;
	return sharp(Buffer.from(svg)).png().toBuffer();
};
const file = (name, buffer) => ({ name, mimeType: 'image/png', buffer });
const wide = file('wide.png', await bands(3000, 500, 'x'));
const portrait = file('portrait.png', await bands(900, 2000, 'y'));
const white = file('white.png', await sharp({ create: { width: 1200, height: 600, channels: 3, background: '#fff' } }).png().toBuffer());

const browser = await chromium.launch();
const newPage = async (opts = {}) => {
	const ctx = await browser.newContext({ viewport: { width: 1440, height: 950 }, reducedMotion: 'reduce', ...opts });
	const page = await ctx.newPage();
	page.setDefaultTimeout(12000);
	page.on('pageerror', (e) => log(false, `page error on ${page.url()}: ${e.message}`));
	page.on('dialog', (d) => d.accept());
	return page;
};
const ready = (page) => page.waitForFunction(() => document.documentElement.dataset.hydrated === 'true');
const open = async (page, url) => {
	const res = await page.goto(BASE + url);
	await ready(page);
	return res.status();
};
const act = async (page, url, form) => {
	const res = await page.request.post(BASE + url, {
		...(form.multipart ? { multipart: form.multipart } : { data: new URLSearchParams(form).toString() }),
		headers: { ...(form.multipart ? {} : { 'content-type': 'application/x-www-form-urlencoded' }), origin: BASE, 'x-sveltekit-action': 'true', accept: 'application/json' },
		maxRedirects: 0
	});
	return { status: res.status(), text: await res.text() };
};

// ---- Master User setup (with mandatory two-factor) ----
const gm = await newPage();
const PW = 'a long admin passphrase';
await open(gm, `/setup?code=${SETUP_CODE}`);
await gm.fill('#username', 'ada');
await gm.fill('#email', 'ada@example.test');
await gm.fill('#password', PW);
await gm.fill('#confirm', PW);
await Promise.all([gm.waitForURL('**/account/two-factor'), gm.click('button.primary')]);
await ready(gm);
await gm.click('text=Type a key instead');
const key = (await gm.locator('code.key').innerText()).replace(/\s/g, '');
await gm.fill('#code', new TOTP({ secret: Secret.fromBase32(key), digits: 6, period: 30, algorithm: 'SHA1' }).generate());
await gm.click('button.primary');
await gm.waitForSelector('text=Save your recovery codes');
await Promise.all([gm.waitForURL((u) => u.pathname !== '/account/two-factor'), gm.click("text=I've saved them, continue")]);
await open(gm, '/login');
const base = new URL(gm.url()).pathname.match(/^\/c\/[^/]+/)[0];
const THEME = `${base}/configuration/appearance/theme`;

// ---- a member without Manage Campaign ----
const made = await act(gm, `${base}/configuration/users/accounts?/create`, [['username', 'pat'], ['name', 'Pat Lowe'], ['email', 'pat@example.test'], ['hours', '72'], ['type', 'standard_user']]);
const member = await newPage();
await open(member, made.text.match(/\/invite\/[A-Za-z0-9_-]+/)[0]);
await member.fill('#password', 'pat long passphrase');
await member.fill('#confirm', 'pat long passphrase');
await Promise.all([member.waitForURL('**/login?done=activated'), member.click('button.primary')]);
await ready(member);
await member.fill('#login', 'pat');
await member.fill('#password', 'pat long passphrase');
await Promise.all([member.waitForURL((u) => u.pathname !== '/login'), member.click('button.primary')]);

// ---- helpers ----
const editor = gm.locator('.sidebar-cover-editor');
const preview = editor.locator('.identity');
const live = (page) => page.locator('.ledger-sidebar .identity');
const loaded = (card) => card.locator('img.sidebar-cover').evaluate((i) => i.decode().then(() => i.naturalWidth > 0));
/** Which band shows at the middle of the card's top edge, where the shade is lightest. */
const band = async (card, atX = 0.4) => {
	// clear of the settings panel's sticky tabs
	await card.evaluate((el) => el.scrollIntoView({ block: 'center' }));
	const { data, info } = await sharp(await card.screenshot()).removeAlpha().raw().toBuffer({ resolveWithObject: true });
	const p = (Math.round(info.height * 0.12) * info.width + Math.round(info.width * atX)) * 3;
	const rgb = [data[p], data[p + 1], data[p + 2]];
	return ['first', 'middle', 'last'][rgb.indexOf(Math.max(...rgb))];
};
const src = (card) => card.locator('img.sidebar-cover').getAttribute('src');
const upload = async (f) => {
	const before = await preview.locator('img.sidebar-cover').getAttribute('src', { timeout: 200 }).catch(() => null);
	await editor.locator('input[type=file]').setInputFiles(f);
	await gm.waitForFunction((b) => {
		const i = document.querySelector('.sidebar-cover-editor img.sidebar-cover');
		return i && i.getAttribute('src') !== b;
	}, before);
	await loaded(preview);
};
const publish = async () => {
	await gm.getByRole('button', { name: 'Publish', exact: true }).click();
	await gm.getByText('Published. Every member').waitFor();
};
const focusAt = async (x, y) => {
	const pad = editor.locator('.pad');
	await pad.locator('img').evaluate((i) => i.decode());
	await pad.scrollIntoViewIfNeeded();
	const b = await pad.boundingBox();
	await gm.mouse.click(b.x + b.width * x, b.y + b.height * y);
};

// ---- default ----
await open(gm, THEME);
await check('without an image the preview and the sidebar show the cover art', async () => (await preview.locator('svg').count()) > 0 && (await editor.locator('img.sidebar-cover').count()) === 0 && (await live(gm).locator('.art.sidebar-cover svg').count()) === 1);
await check('there is nothing to restore yet', async () => (await editor.getByText('Restore default artwork').count()) === 0);

// ---- wide ----
await upload(wide);
await check('the preview card is as big as the card in the sidebar', async () => {
	const [a, b] = [await preview.boundingBox(), await live(gm).boundingBox()];
	return Math.abs(a.width - b.width) <= 1 && Math.abs(a.height - b.height) <= 1;
});
await check('a wide image starts centred', async () => (await band(preview)) === 'middle');
await focusAt(0.02, 0.5);
await check('focal point left shows the left of a wide image', async () => (await band(preview)) === 'first');
await focusAt(0.98, 0.5);
await check('focal point right shows the right of it', async () => (await band(preview)) === 'last');
await check('the arrow keys move the focal point', async () => {
	const pad = editor.locator('.pad');
	const before = await pad.getAttribute('aria-valuenow');
	await pad.press('ArrowLeft');
	return Number(await pad.getAttribute('aria-valuenow')) === Number(before) - 2;
});
await check('the desktop preview frame shows it too', async () => {
	const card = gm.frameLocator('iframe[title="Desktop preview"]').locator('.ledger-sidebar .identity img.sidebar-cover');
	await card.waitFor();
	return (await card.getAttribute('src')) === (await src(preview));
});
await check('before publishing, the sidebar is unchanged for everyone', async () => {
	await open(member, base);
	return (await live(gm).locator('img').count()) === 0 && (await live(member).locator('img').count()) === 0;
});
await gm.getByRole('button', { name: 'Preview', exact: true }).click();
await gm.getByText('Draft saved. The previews').waitFor();
await check('a saved draft survives a reload and stays private', async () => {
	await open(gm, THEME);
	await open(member, base);
	return (await editor.locator('img.sidebar-cover').count()) === 1 && (await live(member).locator('img').count()) === 0;
});
await publish();
const wideSrc = await src(preview);
await check('after publishing and reloading, members see it with the same crop', async () => {
	await open(member, base);
	await loaded(live(member));
	return (await src(live(member))) === wideSrc && (await band(live(member))) === 'last';
});
await check('the banner stays as it was', async () => {
	await open(gm, THEME);
	return gm.locator('#panel-banner input[type=radio][value=none]').first().isChecked();
});

// ---- portrait ----
await upload(portrait);
await check('a new image starts from the centre again', async () => (await band(preview)) === 'middle');
await focusAt(0.5, 0.01);
await check('focal point top shows the top of a portrait image', async () => (await band(preview)) === 'first');
await focusAt(0.5, 0.99);
await check('focal point bottom shows the bottom of it', async () => (await band(preview)) === 'last');
await publish();
await check('the portrait persists after a reload', async () => {
	await open(member, base);
	await loaded(live(member));
	return (await band(live(member))) === 'last';
});

// ---- an image already in the campaign ----
await open(gm, THEME);
await editor.getByRole('button', { name: 'Choose an uploaded image' }).click();
await check('images already uploaded can be picked', async () => {
	await editor.locator('.tile img').evaluateAll((imgs) => Promise.all(imgs.map((i) => ((i.loading = 'eager'), i.decode()))));
	const id = wideSrc.match(/[a-f0-9]{32}/)[0];
	await editor.locator('.tile', { has: gm.locator(`img[src*="${id}"]`) }).click();
	return (await src(preview)) === wideSrc;
});

// ---- legibility over pure white ----
await upload(white);
await publish();
await open(member, base);
await loaded(live(member));
await check('white text has at least 4.5:1 over a white image, on one and two lines, and the button 3:1', async () => {
	const lum = (v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
	for (const name of [null, 'The Exceedingly Long Name of the Wild Wasteland']) {
		if (name) await live(member).locator('.campaign-name').evaluate((a, n) => (a.textContent = n), name);
		const boxes = await live(member).evaluate((c) => {
			const o = c.getBoundingClientRect();
			return ['.campaign-name', '.updated', '.on-cover'].map((s) => {
				const el = c.querySelector(s);
				const r = el.getBoundingClientRect();
				for (const x of [el, ...el.querySelectorAll('*')]) {
					x.style.setProperty('transition', 'none', 'important');
					x.style.setProperty('color', 'transparent', 'important');
				}
				return { top: r.top - o.top, bottom: r.bottom - o.top, left: r.left - o.left + 3, right: r.right - o.left - 3 };
			});
		});
		const { data, info } = await sharp(await live(member).screenshot()).removeAlpha().raw().toBuffer({ resolveWithObject: true });
		await live(member).evaluate((c) => c.querySelectorAll('*').forEach((x) => x.style.removeProperty('color')));
		for (const [i, b] of boxes.entries()) {
			let brightest = 0;
			for (let y = Math.ceil(b.top) + 3; y < b.bottom - 3; y++)
				for (let x = Math.ceil(b.left); x < b.right; x++) {
					const p = (y * info.width + x) * 3;
					brightest = Math.max(brightest, 0.2126 * lum(data[p]) + 0.7152 * lum(data[p + 1]) + 0.0722 * lum(data[p + 2]));
				}
			const ratio = 1.05 / (brightest + 0.05);
			console.log(`    ${['name', 'updated', 'button'][i]}: ${ratio.toFixed(1)}:1`);
			if (ratio < (i === 2 ? 3 : 4.5)) return false;
		}
	}
});
await member.screenshot({ path: `${OUT}/white.png` });
await check('collapsed, the card is a square with the image and still expands', async () => {
	await live(member).getByRole('button').click();
	const b = await live(member).boundingBox();
	await live(member).screenshot({ path: `${OUT}/collapsed.png` });
	await live(member).getByRole('button', { name: 'Expand navigation' }).click();
	return Math.round(b.width) === 48 && Math.round(b.height) === 48;
});

// ---- permissions ----
await check('a member without Manage Campaign gets a 404 for the page', async () => (await member.request.get(BASE + THEME)).status() === 404);
await check('…and for uploading, saving a draft and publishing', async () => {
	const theme = JSON.stringify({ sidebar: { image: null, focusX: 1, focusY: 1 } });
	const results = [await act(member, `${THEME}?/publish`, { theme }), await act(member, `${THEME}?/preview`, { theme }), await act(member, `${THEME}?/upload`, { multipart: { banner: wide } })];
	return results.every((r) => r.status === 404 || /"status":404/.test(r.text));
});
await check('…and the published image is still there', async () => {
	await open(member, base);
	return (await live(member).locator('img.sidebar-cover').count()) === 1;
});

// ---- missing file ----
if (UPLOADS) {
	const id = (await src(live(member))).match(/[a-f0-9]{32}/)[0];
	const hit = fs.readdirSync(UPLOADS, { recursive: true }).map(String).filter((f) => f.includes(id));
	for (const f of hit) fs.renameSync(path.join(UPLOADS, f), path.join(UPLOADS, f) + '.away');
	const fresh = await newPage({ storageState: await member.context().storageState() });
	await check('a missing file falls back to the cover art', async () => {
		await open(fresh, base);
		await live(fresh).locator('.art.sidebar-cover svg').waitFor();
		return hit.length > 0;
	});
	for (const f of hit) fs.renameSync(path.join(UPLOADS, f) + '.away', path.join(UPLOADS, f));
}

// ---- phone ----
const phone = await newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, storageState: await gm.context().storageState() });
await check('phones: the page fits, the control works, and the phone layout has no sidebar card', async () => {
	await open(phone, THEME);
	await phone.locator('.sidebar-cover-editor').scrollIntoViewIfNeeded();
	await loaded(phone.locator('.sidebar-cover-editor .identity'));
	await phone.screenshot({ path: `${OUT}/phone.png` });
	return !(await live(phone).isVisible()) && (await phone.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth));
});

// ---- back to the default ----
await open(gm, THEME);
await editor.getByRole('button', { name: 'Restore default artwork' }).click();
await check('restoring shows the cover art in the preview', async () => (await preview.locator('.art.sidebar-cover svg').count()) === 1);
await publish();
await check('after publishing and reloading, everyone has the cover art again', async () => {
	await open(member, base);
	await open(gm, THEME);
	return (await live(member).locator('img').count()) === 0 && (await live(member).locator('.art.sidebar-cover svg').count()) === 1 && (await editor.locator('img.sidebar-cover').count()) === 0;
});

await browser.close();
console.log(failures ? `\n${failures} failed` : '\nAll checks passed');
process.exit(failures ? 1 : 0);
