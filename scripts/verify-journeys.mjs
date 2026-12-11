// End-to-end check of the four journeys from the dashboard brief.
// Usage: start the app (npm run dev, or npm run build && npm start), then
//   BASE_URL=http://localhost:5173 node scripts/verify-journeys.mjs
// Needs Playwright with Chromium (npm i -D playwright && npx playwright install chromium).
// Writes screenshots to ./test-results/journeys.
import { createRequire } from 'node:module';
import fs from 'node:fs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const BASE = process.env.BASE_URL ?? 'http://localhost:5173';
const OUT = 'test-results/journeys';
fs.mkdirSync(OUT, { recursive: true });

let failures = 0;
const log = (ok, msg) => {
	console.log(`${ok ? '✓' : '✗'} ${msg}`);
	if (!ok) failures++;
};
const check = async (msg, fn) => {
	try {
		const r = await fn();
		log(r !== false, msg);
	} catch (e) {
		log(false, `${msg} — ${e.message.split('\n')[0]}`);
	}
};

const browser = await chromium.launch(
	process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH
		? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH }
		: undefined
);

const ready = (page) => page.waitForFunction(() => document.documentElement.dataset.hydrated === 'true');

async function session(viewport, name) {
	const ctx = await browser.newContext({ viewport });
	const page = await ctx.newPage();
	const errors = [];
	page.on('pageerror', (e) => errors.push(e.message));
	// expected 404s from the access checks are not errors
	page.on('console', (m) => m.type() === 'error' && !/status of 404/.test(m.text()) && errors.push(m.text()));
	return { ctx, page, errors, shot: (n) => page.screenshot({ path: `${OUT}/${name}-${n}.png`, fullPage: false }) };
}

// ---------------------------------------------------------------- desktop, mouse
{
	const { ctx, page, errors, shot } = await session({ width: 1440, height: 900 }, 'desktop');
	console.log('\nJourney 1: exploration campaign');
	await page.goto(BASE + '/');
	await ready(page);
	await check('root opens The Long Spring', async () => page.url().endsWith('/c/long-spring'));
	const feature = page.getByRole('region', { name: 'The Danubian Compact' });
	await check('feature shows a two-paragraph excerpt', async () => (await feature.locator('.excerpt p').count()) === 2);
	await feature.getByRole('button', { name: 'Keep reading' }).click();
	await check('feature expands in place', async () => (await feature.locator('.excerpt p').count()) === 5 && (await feature.getByRole('button', { name: 'Show less' }).getAttribute('aria-expanded')) === 'true');
	await check('a recent edit is linked to the feature', async () => page.getByRole('region', { name: 'Recently edited' }).getByText('Linked to The Danubian Compact').isVisible());
	await feature.locator('.excerpt').getByRole('link', { name: 'Ilona Varga' }).click();
	await page.waitForURL('**/e/ls-varga');
	await check('followed the feature link to the entry', async () => (await page.getByRole('heading', { level: 1 }).textContent()) === 'Commissioner Ilona Varga');
	const bm = page.getByRole('button', { name: /Bookmark/ });
	if ((await bm.getAttribute('aria-pressed')) === 'true') {
		await bm.click();
		await page.getByRole('button', { name: 'Bookmark', pressed: false }).waitFor();
	}
	await page.getByRole('button', { name: 'Bookmark' }).click();
	await page.getByRole('button', { name: 'Bookmarked' }).waitFor();
	await page.reload();
	await ready(page);
	await check('bookmark survives a refresh', async () => (await page.getByRole('button', { name: 'Bookmarked' }).getAttribute('aria-pressed')) === 'true');
	await page.getByRole('link', { name: /^Bookmarks/ }).first().click();
	await page.waitForURL('**/bookmarks');
	await check('bookmark is listed on the Bookmarks page', async () => page.getByRole('main').getByRole('link', { name: 'Commissioner Ilona Varga' }).isVisible());
	await check('activity row opens its entry', async () => {
		await page.goto(BASE + '/c/long-spring');
		await ready(page);
		await page.getByRole('region', { name: 'Recently edited' }).getByRole('link', { name: 'Rail Charter, Clause Nine' }).click();
		await page.waitForURL('**/e/ls-rail');
		return true;
	});
	await shot('1-entry');

	console.log('\nJourney 2: session campaign');
	await page.goto(BASE + '/c/long-spring');
	await ready(page);
	await page.getByRole('button', { name: 'Switch campaign' }).click();
	await page.getByRole('link', { name: /The Ninefold Tide/ }).click();
	await page.waitForURL('**/c/ninefold-tide');
	const roster = page.getByRole('region', { name: /Who’s at the table/ });
	await check('roster shows eight portraits with names', async () => (await roster.getByRole('link').count()) === 8);
	await shot('2-roster');
	await roster.getByRole('link', { name: /Mags Holloway/ }).click();
	await page.waitForURL('**/e/nt-mags');
	await check('character record shows affiliation and location', async () => (await page.getByText('The Low Lantern').first().isVisible()) && (await page.getByRole('link', { name: 'Gullwrack Shoals' }).first().isVisible()));
	await page.locator('.facts').getByRole('link', { name: 'Gullwrack Shoals' }).click();
	await page.waitForURL('**/e/nt-shoals');
	await check('location page lists the character', async () => page.getByRole('region', { name: /People here/ }).getByRole('link', { name: 'Mags Holloway' }).isVisible());
	await page.goto(BASE + '/c/ninefold-tide');
	await ready(page);
	const cals = page.getByRole('region', { name: 'Two calendars, one day' }).getByRole('article');
	await check('two calendars side by side', async () => (await cals.count()) === 2);
	const harborShared = await cals.nth(0).locator('li.shared').innerText();
	const templeShared = await cals.nth(1).locator('li.shared').innerText();
	await check(`shared event in both: "${harborShared.replace(/\s+/g, ' ')}" / "${templeShared.replace(/\s+/g, ' ')}"`, async () => harborShared.includes('Night of the Drowned Bell') && templeShared.includes('Night of the Drowned Bell') && harborShared.includes('in 3 days') && templeShared.includes('in 3 days'));
	await shot('2-calendars');

	console.log('\nJourney 3: directory campaign');
	await page.getByRole('button', { name: 'Switch campaign' }).click();
	await page.getByRole('link', { name: /The Glass Prairie/ }).click();
	await page.waitForURL('**/c/glass-prairie');
	await page.keyboard.press('Control+k');
	const search = page.getByRole('dialog').getByRole('combobox');
	await search.fill('Priya');
	await page.getByRole('listbox', { name: 'Results' }).getByRole('option').first().waitFor();
	await check('search by player name finds Rook first', async () => (await page.getByRole('listbox', { name: 'Results' }).getByRole('option').first().innerText()).includes('Rook') && (await page.getByRole('listbox', { name: 'Results' }).getByRole('option').first().innerText()).includes('Player: Priya Natarajan'));
	await shot('3-search');
	await page.keyboard.press('Enter');
	await page.waitForURL('**/e/gp-rook');
	await check('opened the correct character', async () => (await page.getByRole('heading', { level: 1 }).textContent()) === 'Rook');
	for (const q of ['Mags', 'Danubian', 'Ilona']) {
		await page.keyboard.press('Control+k');
		await search.fill(q);
		await page.getByText(`No entries in The Glass Prairie match “${q}”.`).waitFor();
		await check(`"${q}" from earlier campaigns is not found here`, async () => (await page.getByRole('listbox', { name: 'Results' }).getByRole('option').count()) === 0);
		await page.keyboard.press('Escape');
	}
	const res = await page.request.get(BASE + '/c/glass-prairie/search.json?q=a');
	const ids = (await res.json()).hits.map((h) => h.ref.id);
	await check('search API returns only this campaign’s ids', async () => ids.length > 0 && ids.every((id) => id.startsWith('gp-')));
	await page.goto(BASE + '/c/glass-prairie');
	await ready(page);
	await page.getByLabel('Filter the directory').fill('dana');
	await check('directory filter by player name', async () => (await page.getByRole('region', { name: /Player characters/ }).getByRole('listitem').count()) === 1);
	await page.getByRole('button', { name: /Sessions/ }).click();
	await check('sections collapse', async () => (await page.getByRole('button', { name: /Sessions/ }).getAttribute('aria-expanded')) === 'false');
	await page.getByRole('button', { name: /Sessions/ }).click();

	console.log('\nVisibility as a player');
	await page.goto(BASE + '/c/ninefold-tide');
	await ready(page);
	await page.locator('aside').getByLabel('Viewing as').selectOption({ label: 'Dana Reyes (player)' });
	await page.waitForLoadState('networkidle');
	await check('player does not see the GM-only event', async () => (await page.getByText('Smugglers’ handoff').count()) === 0);
	await page.goto(BASE + '/c/ninefold-tide/e/nt-mags');
	await ready(page);
	await check('player does not see the GM note', async () => (await page.getByText('GM note').count()) === 0);
	await page.goto(BASE + '/c/ninefold-tide/e/nt-shoals');
	await ready(page);
	await check('hidden reference renders as Unknown', async () => page.getByText('Unknown').isVisible());
	await check('GM-only entry is a 404 for the player', async () => (await page.goto(BASE + '/c/ninefold-tide/e/nt-vault')).status() === 404);
	await check('settings page is a 404 for a player', async () => (await page.goto(BASE + '/c/ninefold-tide/settings')).status() === 404);
	await check('non-member campaign is a 404', async () => (await page.goto(BASE + '/c/long-spring')).status() === 404);
	await check('campaign switcher lists only her campaigns', async () => {
		await page.goto(BASE + '/c/ninefold-tide');
		await ready(page);
		await page.getByRole('button', { name: 'Switch campaign' }).click();
		return (await page.locator('#campaign-list a').count()) === 2;
	});
	await page.locator('aside').getByLabel('Viewing as').selectOption({ label: 'Inés Calder (GM)' });
	await page.waitForLoadState('networkidle');
	await check('no console errors on desktop', async () => errors.length === 0 || (console.log(errors), false));
	await ctx.close();
}

// ---------------------------------------------------------------- phone + keyboard
{
	const { ctx, page, errors, shot } = await session({ width: 390, height: 844 }, 'phone');
	console.log('\nJourney 4: phone width and keyboard');
	await page.goto(BASE + '/c/long-spring');
	await ready(page);
	await check('no horizontal scroll at 390px', async () => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
	await check('desktop sidebar hidden, menu button shown', async () => (await page.locator('aside').isHidden()) && (await page.getByRole('button', { name: 'Open menu' }).isVisible()));
	// keyboard only from here
	await page.keyboard.press('Tab'); // skip link
	await check('first Tab reaches the skip link', async () => (await page.evaluate(() => document.activeElement?.textContent)) === 'Skip to content');
	await page.keyboard.press('Tab');
	await page.keyboard.press('Enter'); // open menu
	const drawer = page.getByRole('dialog', { name: 'Campaign menu' });
	await drawer.waitFor();
	await check('drawer opens with focus inside', async () => page.evaluate(() => !!document.activeElement?.closest('dialog')));
	await shot('4-drawer');
	// tab to the campaign switcher
	for (let i = 0; i < 12; i++) {
		if ((await page.evaluate(() => document.activeElement?.textContent?.trim())).startsWith('Switch campaign')) break;
		await page.keyboard.press('Tab');
	}
	await page.keyboard.press('Enter');
	await drawer.getByRole('link', { name: /The Ninefold Tide/ }).focus();
	await page.keyboard.press('Enter');
	await page.waitForURL('**/c/ninefold-tide');
	await check('drawer closes after navigating', async () => !(await drawer.isVisible()));
	const pos = await page.evaluate(() => [...document.querySelectorAll('.calendars article')].map((a) => a.getBoundingClientRect().top + scrollY));
	const rosterBottom = await page.evaluate(() => document.querySelector('.roster')?.getBoundingClientRect().bottom + scrollY);
	await check('calendars stack consecutively after the roster', async () => pos.length === 2 && pos[0] > rosterBottom && pos[1] > pos[0]);
	await page.keyboard.press('/');
	await page.getByRole('dialog').getByRole('combobox').waitFor();
	await page.keyboard.type('marr');
	await page.getByRole('listbox', { name: 'Results' }).getByRole('option').first().waitFor();
	await page.keyboard.press('Enter');
	await page.waitForURL('**/e/nt-marr');
	await check('keyboard search opened Captain Hollis Marr', async () => (await page.getByRole('heading', { level: 1 }).textContent()) === 'Captain Hollis Marr');
	await shot('4-entry');
	// keyboard into a portrait, then its location
	await page.goto(BASE + '/c/ninefold-tide');
	await ready(page);
	await page.getByRole('link', { name: /Sabine Okoro-Lisle/ }).focus();
	await check('portrait shows a visible focus ring', async () => page.evaluate(() => getComputedStyle(document.activeElement).outlineStyle !== 'none'));
	await page.keyboard.press('Enter');
	await page.waitForURL('**/e/nt-sabine');
	await page.locator('.facts').getByRole('link', { name: 'Saltglass Observatory' }).focus();
	await page.keyboard.press('Enter');
	await page.waitForURL('**/e/nt-observatory');
	await check('reached the location by keyboard', async () => true);
	await page.goto(BASE + '/c/glass-prairie');
	await ready(page);
	await check('directory: no horizontal scroll', async () => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
	await page.getByRole('button', { name: `Search The Glass Prairie` }).click();
	await page.keyboard.type('tomás');
	await page.getByRole('listbox', { name: 'Results' }).getByRole('option').first().waitFor();
	await check('phone search by player name finds Zeke', async () => (await page.getByRole('listbox', { name: 'Results' }).getByRole('option').first().innerText()).includes('Marlowe'));
	await shot('4-search');
	await check('no console errors on phone', async () => errors.length === 0 || (console.log(errors), false));
	await ctx.close();
}

// ---------------------------------------------------------------- desktop collapse + settings
{
	const { ctx, page, errors, shot } = await session({ width: 1280, height: 800 }, 'collapse');
	await page.goto(BASE + '/c/long-spring');
	await ready(page);
	await page.getByRole('button', { name: 'Collapse navigation' }).click();
	await page.reload();
	await ready(page);
	await check('collapsed rail persists after refresh', async () => page.getByRole('button', { name: 'Expand navigation' }).isVisible());
	await check('rail links keep accessible names', async () => page.getByRole('link', { name: 'Characters' }).isVisible());
	await shot('rail');
	await page.getByRole('button', { name: 'Expand navigation' }).click();

	console.log('\nDashboard settings stored with the campaign');
	await page.goto(BASE + '/c/glass-prairie');
	await ready(page);
	const initialShellStyle = (await page.locator('.shell').getAttribute('style')) ?? '';

	await page.goto(BASE + '/c/glass-prairie/settings');
	await ready(page);
	await shot('settings');

	// Verify visible controls and initial selected states
	await check('settings page shows all five configuration cards', async () => {
		const legends = await page.locator('fieldset legend').allInnerTexts();
		return ['Dashboard sections', 'Navigation', 'Dashboard arrangement', 'Campaign cover', 'Campaign accent'].every((name) =>
			legends.some((l) => l.includes(name))
		);
	});
	await check('section visibility checkboxes and heading inputs are visible with initial values', async () => {
		const expected = [
			['s-intro', 'The setting'],
			['s-pcs', 'Player characters'],
			['s-sessions', 'Sessions'],
			['s-allies', 'Allies']
		];
		for (const [id, title] of expected) {
			const cb = page.locator(`#en-${id}`);
			const input = page.locator(`#ti-${id}`);
			if (!(await cb.isVisible()) || !(await cb.isChecked())) return false;
			if (!(await input.isVisible()) || (await input.inputValue()) !== title) return false;
		}
		return (
			(await page.getByRole('button', { name: 'Move Introduction up' }).isDisabled()) &&
			(await page.locator('#move-s-allies\\:down').isDisabled()) &&
			(await page.getByRole('button', { name: 'Move Session directory up' }).isEnabled())
		);
	});
	await check('navigation group checkboxes show initial selected state', async () => {
		const world = page.getByRole('checkbox', { name: /^World\b/ });
		const time = page.getByRole('checkbox', { name: /^Timekeeping\b/ });
		const sessions = page.getByRole('checkbox', { name: /^Session material\b/ });
		return (
			(await world.isVisible()) &&
			(await world.isChecked()) &&
			(await time.isVisible()) &&
			!(await time.isChecked()) &&
			(await sessions.isVisible()) &&
			(await sessions.isChecked())
		);
	});
	await check('layout radios are visible with Directory selected', async () => {
		const explore = page.getByRole('radio', { name: /^Exploration\b/ });
		const sessionLayout = page.getByRole('radio', { name: /^Session\b/ });
		const directory = page.getByRole('radio', { name: /^Directory\b/ });
		return (
			(await explore.isVisible()) &&
			!(await explore.isChecked()) &&
			(await sessionLayout.isVisible()) &&
			!(await sessionLayout.isChecked()) &&
			(await directory.isVisible()) &&
			(await directory.isChecked())
		);
	});
	await check('cover radios and artwork are visible with Glass plains at sunset selected', async () => {
		const covers = page.locator('label.cover');
		const selected = page.getByRole('radio', { name: 'Glass plains at sunset' });
		return (await covers.count()) === 6 && (await covers.locator('svg').count()) === 6 && (await selected.isVisible()) && (await selected.isChecked());
	});
	await check('accent colour control shows initial hex value', async () => {
		const accent = page.getByLabel('Accent colour');
		return (
			(await accent.isVisible()) &&
			(await accent.inputValue()) === '#9a4a1f' &&
			(await page.locator('.accent-card code').innerText()).trim() === '#9a4a1f'
		);
	});

	// Reorder a section via Move button
	await page.getByRole('button', { name: 'Move Session directory up' }).click();
	await page.getByRole('status').filter({ hasText: 'Settings saved.' }).waitFor();

	// Change visibility, heading, navigation groups, layout, cover art, and accent colour, then save
	await page.locator('#en-s-allies').uncheck();
	await page.locator('#ti-s-sessions').fill('Field logs');
	await page.getByRole('checkbox', { name: /^Session material\b/ }).uncheck();
	await page.getByRole('radio', { name: /^Exploration\b/ }).check();
	await page.getByRole('radio', { name: 'Observatory under stars' }).check();
	await page.getByLabel('Accent colour').fill('#1f6a85');
	await page.getByRole('button', { name: 'Save configuration' }).click();
	await page.getByRole('status').filter({ hasText: 'Settings saved.' }).waitFor();

	// Reload settings page and confirm every changed state persisted
	await page.reload();
	await ready(page);
	await check('saved settings persist after reloading the settings page', async () => {
		return (
			!(await page.locator('#en-s-allies').isChecked()) &&
			(await page.locator('#en-s-sessions').isChecked()) &&
			(await page.locator('#ti-s-sessions').inputValue()) === 'Field logs' &&
			!(await page.getByRole('checkbox', { name: /^Session material\b/ }).isChecked()) &&
			(await page.getByRole('checkbox', { name: /^World\b/ }).isChecked()) &&
			(await page.getByRole('radio', { name: /^Exploration\b/ }).isChecked()) &&
			(await page.getByRole('radio', { name: 'Observatory under stars' }).isChecked()) &&
			(await page.getByLabel('Accent colour').inputValue()) === '#1f6a85' &&
			(await page.locator('.accent-card code').innerText()).trim() === '#1f6a85'
		);
	});

	// Confirm the saved configuration on the shared dashboard
	await page.goto(BASE + '/c/glass-prairie');
	await ready(page);
	const order = await page.locator('.dir h2').allInnerTexts();
	await check(`section order, heading, and visibility saved: ${order.map((t) => t.split('\n')[0].trim()).join(', ')}`, async () => {
		return order.length === 2 && order[0].includes('Field logs') && order[1].includes('Player characters') && !order.some((t) => t.includes('Allies'));
	});
	await check('navigation group change hides Session material in sidebar', async () => {
		const sidebar = page.locator('aside');
		return (
			(await sidebar.getByRole('link', { name: /Characters/ }).isVisible()) &&
			(await sidebar.getByRole('link', { name: /Session logs/ }).count()) === 0
		);
	});
	await check('layout change updates dashboard and campaign switcher', async () => {
		const hasLayoutClass = (await page.locator('.shell.layout-explore').count()) === 1 && (await page.locator('.dashboard.layout-explore').count()) === 1;
		await page.getByRole('button', { name: 'Switch campaign' }).click();
		const switcherText = await page.locator('#campaign-list a[href="/c/glass-prairie"]').innerText();
		await page.keyboard.press('Escape');
		return hasLayoutClass && switcherText.includes('Exploration layout');
	});
	await check('cover art change updates campaign sidebar cover', async () => {
		const svg = await page.locator('aside .identity .cover').innerHTML();
		return svg.includes('#0b1026') && !svg.includes('#f4b27a');
	});
	await check('accent colour change updates campaign theme variables', async () => {
		const updatedStyle = (await page.locator('.shell').getAttribute('style')) ?? '';
		return updatedStyle.includes('--accent-l:#1f6a85') && updatedStyle !== initialShellStyle;
	});

	// Restore original settings so repeated runs stay clean
	await page.goto(BASE + '/c/glass-prairie/settings');
	await ready(page);
	await page.locator('#en-s-allies').check();
	await page.locator('#ti-s-sessions').fill('Sessions');
	await page.getByRole('checkbox', { name: /^Session material\b/ }).check();
	await page.getByRole('radio', { name: /^Directory\b/ }).check();
	await page.getByRole('radio', { name: 'Glass plains at sunset' }).check();
	await page.getByLabel('Accent colour').fill('#9a4a1f');
	await page.getByRole('button', { name: 'Move Session directory down' }).click();
	await page.getByRole('status').filter({ hasText: 'Settings saved.' }).waitFor();

	await page.goto(BASE + '/c/glass-prairie');
	await ready(page);
	const restoredOrder = await page.locator('.dir h2').allInnerTexts();
	await check('restored original dashboard configuration', async () => {
		return (
			restoredOrder.length === 3 &&
			restoredOrder[0].includes('Player characters') &&
			restoredOrder[1].includes('Sessions') &&
			restoredOrder[2].includes('Allies') &&
			(await page.locator('.dashboard.layout-directory').count()) === 1
		);
	});
	await check('no console errors in collapse and settings checks', async () => errors.length === 0 || (console.log(errors), false));
	await ctx.close();
}

await browser.close();
console.log(failures ? `\n${failures} check(s) failed` : '\nAll journey checks passed');
process.exit(failures ? 1 : 0);
