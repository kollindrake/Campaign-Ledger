// End-to-end check of video and audio in entry text: adding both with the
// editor's buttons, dropping a file in, what is refused, playing and seeking,
// a GM secret, a player, a phone and the public site.
// Usage: start the app on a throwaway copy of the demo campaign whose accounts
// have passwords (LEDGER_CAMPAIGN=ninefold-tide), then
//   BASE_URL=http://localhost:3000 MEDIA=/dir/with/files LEDGER_PASSWORD=… node scripts/verify-entry-media.mjs
// MEDIA holds storm.webm (a landscape video), song.mp3, secret.webm, voice.webm
// (sound only) and broken.webm (not a video). It rewrites the text of an entry,
// so never run it against real campaign data.
// Needs Playwright with Chromium. Screenshots go to ./test-results/entry-media.
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';

const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');

const BASE = process.env.BASE_URL ?? 'http://localhost:3000';
const PASSWORD = process.env.LEDGER_PASSWORD ?? 'verify-pass-123';
const C = process.env.LEDGER_CAMPAIGN ?? 'ninefold-tide';
const MEDIA = process.env.MEDIA;
if (!MEDIA) throw new Error('Set MEDIA to the folder with the test files.');
const file = (f) => path.join(MEDIA, f);
const OUT = process.env.OUT_DIR ?? 'test-results/entry-media';
const ENTRY = `/c/${C}/e/lamplit_quay`;
fs.mkdirSync(OUT, { recursive: true });

let failures = 0;
const check = async (msg, fn) => {
	let ok = false;
	let why = '';
	try {
		ok = (await fn()) !== false;
	} catch (e) {
		why = ` — ${e.message.split('\n')[0]}`;
	}
	console.log(`${ok ? '✓' : '✗'} ${msg}${why}`);
	if (!ok) failures++;
};

const browser = await chromium.launch();
const errors = [];
const go = async (page, url) => {
	await page.goto(BASE + url);
	await page.waitForFunction(() => document.documentElement.dataset.hydrated === 'true', null, { timeout: 15000 }).catch(() => {});
};
async function session(login, options) {
	const ctx = await browser.newContext(options);
	ctx.setDefaultTimeout(8000);
	const page = await ctx.newPage();
	page.on('pageerror', (e) => errors.push(e.message));
	page.on('console', (m) => m.type() === 'error' && !/status of 404/.test(m.text()) && errors.push(m.text()));
	if (login) {
		await go(page, '/login');
		await page.fill('#login', login);
		await page.fill('#password', PASSWORD);
		await Promise.all([page.waitForURL((u) => !u.pathname.startsWith('/login')), page.getByRole('button', { name: 'Sign in' }).click()]);
	}
	return page;
}
const desktop = { viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 2 };
const status = async (page, url) => (await page.request.get(BASE + url)).status();
/** Play a player for a moment, then jump to `to` seconds. */
const plays = (loc, to) =>
	loc.evaluate(async (m, to) => {
		m.muted = true;
		await m.play();
		await new Promise((r) => setTimeout(r, 500));
		const moved = m.currentTime > 0.1;
		m.pause();
		const sought = new Promise((r) => m.addEventListener('seeked', r, { once: true }));
		m.currentTime = to;
		await sought;
		return moved && Math.abs(m.currentTime - to) < 0.5 && !m.error;
	}, to);

// ---------- GM ----------
const gm = await session('ines', desktop);
const dialog = gm.locator('dialog[open]');
const text = gm.locator('#entry-md');
const tool = (name) => gm.locator('.md-tools').getByRole('button', { name, exact: true });
await go(gm, `${ENTRY}?mode=edit`);
await text.waitFor();
const before = await text.inputValue();

await check('a file the browser can’t play is refused with a reason', async () => {
	await tool('Video').click();
	await dialog.locator('input[type=file]').setInputFiles(file('broken.webm'));
	await dialog.getByRole('alert').waitFor();
	return /can’t play that file/.test(await dialog.getByRole('alert').innerText()) && (await dialog.getByRole('button', { name: 'Add to the text' }).isDisabled());
});
await check('a video uploads, takes its title from the file and shows in the preview', async () => {
	await dialog.locator('input[type=file]').setInputFiles(file('storm.webm'));
	await dialog.locator('.preview video').waitFor();
	await dialog.getByLabel('Title').fill('The storm over the quay');
	await dialog.getByLabel('Caption').fill('The night the lamps went out');
	await gm.waitForTimeout(400);
	await gm.screenshot({ path: `${OUT}/1-video-form.png` });
	return /^Uploaded/.test(await dialog.getByRole('status').innerText());
});
await check('adding it writes one line and leaves the rest of the text alone', async () => {
	await dialog.getByRole('button', { name: 'Add to the text' }).click();
	await dialog.waitFor({ state: 'detached' });
	const v = await text.inputValue();
	const line = /!\[The storm over the quay\]\([a-f0-9]{32}\.webm "The night the lamps went out"\)/.exec(v)?.[0];
	return !!line && v.replace(line, '').replace(/\n{2,}/g, '\n\n').trim() === before.trim();
});
await check('the Video button edits the video the cursor is on', async () => {
	await text.evaluate((el) => {
		const at = el.value.indexOf('![The storm') + 4;
		el.setSelectionRange(at, at);
	});
	await tool('Video').click();
	const title = await dialog.getByLabel('Title').inputValue();
	await dialog.getByRole('button', { name: 'Cancel' }).click();
	await dialog.waitFor({ state: 'detached' });
	return title === 'The storm over the quay';
});
await check('audio uploads and is added beside the text', async () => {
	await text.evaluate((el) => el.setSelectionRange(0, 0));
	await tool('Audio').click();
	await dialog.locator('input[type=file]').setInputFiles(file('song.mp3'));
	await dialog.locator('.preview audio').waitFor();
	await dialog.getByLabel('Title').fill('Song of the harbor');
	await dialog.getByLabel('Position').selectOption('right');
	await gm.waitForTimeout(400);
	await gm.screenshot({ path: `${OUT}/2-audio-form.png` });
	await dialog.getByRole('button', { name: 'Add to the text' }).click();
	await dialog.waitFor({ state: 'detached' });
	return /^!\[Song of the harbor\]\([a-f0-9]{32}\.mp3\)\{right\}\n\n/.test(await text.inputValue());
});
const drop = (name, type) =>
	text.evaluate(
		(ta, { b64, name, type }) => {
			ta.setSelectionRange(ta.value.length, ta.value.length);
			const dt = new DataTransfer();
			dt.items.add(new File([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], name, { type }));
			ta.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
		},
		{ b64: fs.readFileSync(file(name)).toString('base64'), name, type }
	);
await check('dropping a file adds it; a WebM with only sound becomes an audio player', async () => {
	await drop('voice.webm', 'video/webm');
	await gm.waitForFunction(() => /!\[voice\]\([a-f0-9]{32}\.weba ""\)/.test(document.querySelector('#entry-md').value));
	await drop('secret.webm', 'video/webm');
	await gm.waitForFunction(() => /!\[secret\]\([a-f0-9]{32}\.webm ""\)/.test(document.querySelector('#entry-md').value));
	await text.fill((await text.inputValue()).replace(/!\[secret\].*/, (m) => `:::secret\n${m}\n:::`));
});
await gm.getByRole('button', { name: 'Split', exact: true }).click();
await gm.locator('.md-preview video').first().waitFor();
await gm.waitForTimeout(400);
await gm.screenshot({ path: `${OUT}/3-editor.png` });
await gm.getByRole('button', { name: 'Write', exact: true }).click();
await gm.getByRole('button', { name: 'Save and read' }).click();
await gm.locator('.lore.body .rt-media').first().waitFor();
const urls = await gm.locator('.lore.body').locator('video, audio').evaluateAll((els) => els.map((e) => e.getAttribute('src').replace(/#.*/, '')));
const secretUrl = (await gm.locator('.lore.body .rt-secret video').getAttribute('src')).replace(/#.*/, '');

await check('the saved page plays and seeks video and audio', async () => urls.length === 4 && (await plays(gm.locator('.lore.body video').first(), 8)) && (await plays(gm.locator('.lore.body audio').first(), 15)));
await check('the audio player sits beside the text, and the video keeps its shape', async () => {
	const audio = await gm.locator('.lore.body .rt-media.align-right').boundingBox();
	const p = await gm.locator('.lore.body .rt-p').first().boundingBox();
	const v = await gm.locator('.lore.body video').first().boundingBox();
	return Math.abs(audio.y - p.y) < 40 && audio.x > p.x + 200 && Math.abs(v.width / v.height - 16 / 9) < 0.02;
});
await gm.evaluate(() => scrollTo(0, 0));
await gm.screenshot({ path: `${OUT}/4-entry-page.png`, fullPage: true });

// ---------- player ----------
const player = await session('dana', desktop);
await check('a player gets the players, but not the one in the GM secret', async () => {
	await go(player, ENTRY);
	return (await player.locator('.lore.body').locator('video, audio').count()) === 3 && !(await player.content()).includes(secretUrl) && (await plays(player.locator('.lore.body video').first(), 8));
});
await check('the secret file is a 404 for a player, and any file for a visitor', async () => {
	const visitor = await session(null, desktop);
	const shared = urls.find((u) => u !== secretUrl);
	return (await status(player, shared)) === 200 && (await status(player, secretUrl)) === 404 && (await status(gm, secretUrl)) === 200 && (await status(visitor, shared.replace(/.*\//, '/media/'))) === 404;
});
await check('a player can’t upload', async () => {
	const r = await player.request.post(`${BASE}/c/${C}/media`, { headers: { 'content-type': 'application/octet-stream', origin: BASE, 'x-upload-id': 'a'.repeat(20), 'x-upload-offset': '0', 'x-upload-total': '4' }, data: Buffer.from('fLaC') });
	return r.status() === 404 && (await status(player, `/c/${C}/media`)) === 404;
});

// ---------- phone ----------
const { defaultBrowserType: _, ...pixel } = devices['Pixel 7'];
const phone = await session('dana', pixel);
await check('on a phone the players take the full width and nothing scrolls sideways', async () => {
	await go(phone, ENTRY);
	const widths = await phone.locator('.lore.body').locator('video, audio').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().width));
	return widths.every((w) => w > 280) && (await phone.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 0;
});
await phone.screenshot({ path: `${OUT}/5-phone.png`, fullPage: true });
const phoneGm = await session('ines', pixel);
await check('the form fits a phone', async () => {
	await go(phoneGm, `${ENTRY}?mode=edit`);
	await phoneGm.locator('.md-tools').getByRole('button', { name: 'Video', exact: true }).click();
	const d = phoneGm.locator('dialog[open]');
	await d.waitFor();
	await phoneGm.screenshot({ path: `${OUT}/6-phone-form.png` });
	return d.evaluate((el) => el.scrollWidth <= el.clientWidth);
});

// ---------- public site ----------
await check('a visitor can play them once the entry is published, without the secret', async () => {
	await go(gm, ENTRY);
	await gm.getByRole('button', { name: 'Publish to public site' }).click();
	await gm.getByText('On the public site.').waitFor();
	const visitor = await session(null, desktop);
	await go(visitor, '/e/lamplit_quay');
	const ok = (await visitor.locator('video, audio').count()) === 3 && (await plays(visitor.locator('video').first(), 8));
	await visitor.screenshot({ path: `${OUT}/7-public.png`, fullPage: true });
	return ok && (await status(visitor, secretUrl.replace(/.*\//, '/media/'))) === 404;
});

await check(`no errors in the browser console${errors.length ? `: ${errors[0]}` : ''}`, () => errors.length === 0);
await browser.close();
console.log(failures ? `${failures} failed` : 'All checks passed');
process.exit(failures ? 1 : 0);
