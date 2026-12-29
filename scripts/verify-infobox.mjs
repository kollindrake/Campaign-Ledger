// End-to-end check of infoboxes: adding one with the form, the block it writes,
// editing it again, the reading page (beside the text, hide buttons, links), a
// phone, what a player gets of a GM secret inside one, and the public site.
// Usage: start the app on a throwaway copy of the demo campaign whose accounts
// have passwords (LEDGER_CAMPAIGN=ninefold-tide), then
//   BASE_URL=http://localhost:3000 IMAGE=/path/to/picture.png LEDGER_PASSWORD=… node scripts/verify-infobox.mjs
// It rewrites the text of an entry, so never run it against real campaign data.
// Needs Playwright with Chromium. Screenshots go to ./test-results/infobox.
import { createRequire } from 'node:module';
import fs from 'node:fs';

const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');

const BASE = process.env.BASE_URL ?? 'http://localhost:3000';
const PASSWORD = process.env.LEDGER_PASSWORD ?? 'verify-pass-123';
const C = process.env.LEDGER_CAMPAIGN ?? 'ninefold-tide';
const IMAGE = process.env.IMAGE;
const OUT = process.env.OUT_DIR ?? 'test-results/infobox';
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
const ready = (page) => page.waitForFunction(() => document.documentElement.dataset.hydrated === 'true', null, { timeout: 15000 });
const go = async (page, url) => {
	const r = await page.goto(BASE + url);
	await ready(page).catch(() => {});
	return r;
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

// ---------- GM ----------
const gm = await session('ines', desktop);
const dialog = gm.locator('dialog[open]');
const text = gm.locator('#entry-md');
const part = (n) => dialog.locator('.part').nth(n);
const addPart = (name) => dialog.locator('.adds').getByRole('button', { name }).click();

await go(gm, `${ENTRY}?mode=edit`);
await text.waitFor();
const before = await text.inputValue();

await check('the Infobox button opens a new box titled after the entry', async () => {
	await gm.getByRole('button', { name: 'Infobox', exact: true }).click();
	return (await dialog.getByLabel('Title').inputValue()) === 'The Lamplit Quay' && (await dialog.getByRole('button', { name: 'Add to the text' }).isDisabled());
});
await check('rows, a link picked from the list, sections and a shaded line can be filled in', async () => {
	await part(0).getByLabel('Label').fill('Other names');
	await part(0).getByLabel('Value', { exact: true }).fill('The Lanterns\nQuay Nine');
	await part(1).getByLabel('Label').fill('Known for');
	await part(1).getByLabel('Value', { exact: true }).pressSequentially('((');
	await gm.locator('[role="listbox"] [role="option"]').first().waitFor();
	await gm.keyboard.press('Enter');
	await part(2).getByLabel('Label').fill('Type');
	await part(2).getByLabel('Value', { exact: true }).fill('Harbour | market');
	await addPart('Section');
	await part(3).getByLabel('Section heading').fill('Traits');
	await part(3).getByLabel('Hide button').selectOption('open');
	await addPart('Row');
	await part(4).getByLabel('Label').fill('Depth');
	await part(4).getByLabel('Value', { exact: true }).fill('6–7 fathoms');
	await part(4).getByRole('button', { name: 'Add another below' }).click();
	await part(5).getByLabel('Label').fill('Berths');
	await part(5).getByLabel('Value', { exact: true }).fill('30–40');
	await addPart('Section');
	await part(6).getByLabel('Section heading').fill('Harbour rolls');
	await addPart('Row');
	await part(7).getByRole('button', { name: 'Add a value' }).click();
	await part(7).getByLabel('Label').fill('**HR**');
	await part(7).getByLabel('Value', { exact: true }).fill('Section 2');
	await part(7).getByLabel('Value 2').fill('[ledger](https://example.com)');
	await addPart('Shaded line');
	await part(8).getByLabel('Shaded line').fill('A quay of the *Ninefold Tide*');
	return (await dialog.locator('.rt-ib-rows tr').count()) === 6;
});
if (IMAGE)
	await check('a picture uploads into it, at the top', async () => {
		await dialog.locator('input[type=file]').setInputFiles(IMAGE);
		await part(0).getByLabel('Caption').fill('The quay at dusk');
		return (await dialog.locator('.preview img').count()) === 1;
	});
await gm.waitForTimeout(400);
await gm.screenshot({ path: `${OUT}/1-form.png` });

await check('Enter in a field does not submit the page', async () => {
	await dialog.getByLabel('Title').press('Enter');
	return (await dialog.count()) === 1;
});
await check('adding it writes one block above the text, which is unchanged', async () => {
	await dialog.getByRole('button', { name: 'Add to the text' }).click();
	await dialog.waitFor({ state: 'detached' });
	const v = await text.inputValue();
	return v.startsWith(':::infobox The Lamplit Quay\n') && v.endsWith(before) && v.includes('Lanterns<br>Quay Nine') && v.includes('Harbour \\| market');
});
await check('Ctrl+Z takes it out again and Ctrl+Y brings it back', async () => {
	await text.focus();
	const v = await text.inputValue();
	await gm.keyboard.press('Control+z');
	const undone = await text.inputValue();
	await gm.keyboard.press('Control+y');
	return undone === before && (await text.inputValue()) === v;
});
await gm.screenshot({ path: `${OUT}/2-editor.png` });

const save = async () => {
	await gm.getByRole('button', { name: 'Save and read' }).click();
	await gm.locator('.lore.body').waitFor();
};
await check('it saves, and shows to the right of the text', async () => {
	await save();
	const box = await gm.locator('.lore.body .rt-infobox').boundingBox();
	const p = await gm.locator('.lore.body .rt-p').first().boundingBox();
	const range = await gm.locator('.lore.body .rt-p').first().evaluate((el) => {
		const r = document.createRange();
		r.selectNodeContents(el);
		return r.getBoundingClientRect().right;
	});
	return Math.abs(p.y - box.y) < 40 && range <= box.x + 1;
});
await gm.locator('.lore.body').scrollIntoViewIfNeeded();
await gm.screenshot({ path: `${OUT}/3-page.png`, fullPage: true });
await check('the hide button folds its section only', async () => {
	const sec = gm.locator('.rt-ib-fold');
	await sec.locator('summary').click();
	return !(await gm.getByText('6–7 fathoms').isVisible()) && (await gm.getByText('Section 2').isVisible()) && (await sec.locator('.when-closed').isVisible());
});

// a second box, of links, with a GM secret in it
await go(gm, `${ENTRY}?mode=edit`);
await check('the button opens the box again with every field as it was', async () => {
	await gm.getByRole('button', { name: 'Infobox', exact: true }).click();
	const o = IMAGE ? 1 : 0;
	return (
		(await dialog.locator('.part').count()) === 9 + o &&
		(await part(o).getByLabel('Value', { exact: true }).inputValue()) === 'The Lanterns\nQuay Nine' &&
		(await part(2 + o).getByLabel('Value', { exact: true }).inputValue()) === 'Harbour | market' &&
		/^\(\(.+\)\)$/.test(await part(1 + o).getByLabel('Value', { exact: true }).inputValue()) &&
		(await part(3 + o).getByLabel('Hide button').inputValue()) === 'open'
	);
});
await check('another box can be added, as a list of links on the left with a hide button', async () => {
	await dialog.getByRole('button', { name: 'Add another', exact: true }).click();
	await dialog.getByRole('button', { name: /^Links/ }).click();
	await dialog.getByLabel('Title').fill('Harbour pages');
	await dialog.getByLabel('Position').selectOption('left');
	await dialog.locator('.head').getByLabel('Hide button').selectOption('open');
	await part(0).getByLabel('Section heading').fill('People');
	await part(1).getByLabel('Line across').fill('((Oriel Fenwick))');
	await part(2).getByLabel('Line across').fill('((The Tidewardens))');
	await addPart('Section');
	await part(3).getByLabel('Section heading').fill('Places');
	await addPart('Line or link');
	await part(4).getByLabel('Line across').fill('((The Lamplit Quay))');
	await gm.waitForTimeout(300);
	await gm.screenshot({ path: `${OUT}/4-links-form.png` });
	await dialog.getByRole('button', { name: 'Add to the text' }).click();
	await dialog.waitFor({ state: 'detached' });
	const v = await text.inputValue();
	await text.fill(v.replace('## Places', ':::secret\n| True owner | Nobody living |\n:::\n\n## Places'));
	await save();
	return (await gm.locator('.lore.body .rt-infobox').count()) === 2 && (await gm.getByText('Nobody living').isVisible());
});
await gm.screenshot({ path: `${OUT}/5-both.png`, fullPage: true });

await check('words stay whole in a box with a two-value row, one value uses the full width, and a long address still fits', async () => {
	await go(gm, `/c/${C}/e/rope_market?mode=edit`);
	await text.fill(':::infobox Caesar\n| Government Type | Totalitarian Dictatorship |\n| Governance | Power centralized in the Caesar |\n| Founders | Edward Sallow | Joshua Graham |\n:::\n\n:::infobox Address {left}\n| Site | https://example.com/a-very-long-address-that-has-no-spaces-in-it |\n| A | B | C |\n:::\n\nText.');
	await save();
	const r = await gm.locator('.lore.body .rt-infobox').evaluateAll((boxes) => {
		// how many lines one word takes
		const lines = (el, word) => {
			const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
			while (w.nextNode() && !w.currentNode.data.includes(word));
			const t = w.currentNode;
			const range = document.createRange();
			range.setStart(t, t.data.indexOf(word));
			range.setEnd(t, t.data.indexOf(word) + word.length);
			return range.getClientRects().length;
		};
		return {
			words: ['Government', 'Totalitarian', 'Dictatorship', 'Governance', 'centralized', 'Founders', 'Edward', 'Joshua', 'Graham'].map((w) => lines(boxes[0], w)),
			right: [...boxes[0].querySelectorAll('tr')].map((tr) => Math.round(tr.lastElementChild.getBoundingClientRect().right)),
			fits: boxes.map((b) => b.scrollWidth <= b.clientWidth)
		};
	});
	await gm.locator('.lore.body .rt-infobox').first().screenshot({ path: `${OUT}/9-columns.png` });
	await gm.locator('.lore.body').screenshot({ path: `${OUT}/9-both.png` });
	return r.words.every((n) => n === 1) && new Set(r.right).size === 1 && r.fits.every(Boolean);
});

// ---------- player ----------
const player = await session('dana', desktop);
await check('a player gets the boxes and the picture, but not the secret row', async () => {
	await go(player, ENTRY);
	const loaded = !IMAGE || (await player.locator('.rt-infobox img').evaluate(async (i) => (await i.decode().catch(() => {}), i.naturalWidth > 0)));
	return loaded && (await player.locator('.lore.body .rt-infobox').count()) === 2 && !(await player.content()).includes('Nobody living');
});

// ---------- phone ----------
const { defaultBrowserType: _, ...pixel } = devices['Pixel 7'];
const phone = await session('dana', pixel);
await check('on a phone each box takes the full width and nothing scrolls sideways', async () => {
	await go(phone, ENTRY);
	const box = await phone.locator('.rt-infobox').first().boundingBox();
	const wide = await phone.evaluate(() => document.documentElement.scrollWidth - innerWidth);
	await phone.locator('.rt-infobox').first().scrollIntoViewIfNeeded();
	return box.width > 300 && wide <= 0;
});
await phone.screenshot({ path: `${OUT}/6-phone.png`, fullPage: true });
const phoneGm = await session('ines', pixel);
await check('the form fits a phone', async () => {
	await go(phoneGm, `${ENTRY}?mode=edit`);
	await phoneGm.getByRole('button', { name: 'Infobox', exact: true }).click();
	const d = phoneGm.locator('dialog[open]');
	await d.locator('.part').first().waitFor();
	await phoneGm.screenshot({ path: `${OUT}/7-phone-form.png` });
	return d.evaluate((el) => el.scrollWidth <= el.clientWidth);
});

// ---------- public site ----------
await check('a visitor sees the box and its picture on a published entry, without the secret', async () => {
	await go(gm, ENTRY);
	await gm.getByRole('button', { name: 'Publish to public site' }).click();
	await gm.getByText('On the public site.').waitFor();
	const visitor = await session(null, desktop);
	await go(visitor, '/e/lamplit_quay');
	const loaded = !IMAGE || (await visitor.locator('.rt-infobox img').evaluate(async (i) => (await i.decode().catch(() => {}), i.naturalWidth > 0)));
	await visitor.screenshot({ path: `${OUT}/8-public.png`, fullPage: true });
	return loaded && (await visitor.locator('.rt-infobox').count()) === 2 && !(await visitor.content()).includes('Nobody living');
});

// ---------- removing ----------
await check('Remove takes the box the cursor is in out of the text', async () => {
	await go(gm, `${ENTRY}?mode=edit`);
	await text.evaluate((el) => el.setSelectionRange(5, 5));
	await gm.getByRole('button', { name: 'Infobox', exact: true }).click();
	await dialog.getByRole('button', { name: 'Remove', exact: true }).click();
	await dialog.waitFor({ state: 'detached' });
	const v = await text.inputValue();
	return !v.includes(':::infobox The Lamplit Quay') && v.includes(':::infobox Harbour pages');
});

await check(`no errors in the browser console${errors.length ? `: ${errors[0]}` : ''}`, () => errors.length === 0);
await browser.close();
console.log(failures ? `${failures} failed` : 'All checks passed');
process.exit(failures ? 1 : 0);
