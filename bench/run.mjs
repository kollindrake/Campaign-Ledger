// Measure one running stack: reads, saves, sign-in, health during saves,
// with response bytes and PostgreSQL row operations. Prints one JSON object.
// Usage: node bench/run.mjs BASE PROJECT OWNER.json [--reads] [--writes] [--signin] [--n=30]
//   BASE     http://127.0.0.1:PORT of the app
//   PROJECT  its compose project (for psql inside the db container)
//
// Reads: one first request (reported separately), then N warm sequential
// requests per case, as the fixture's Owner (GM), `accept-encoding: identity`.
// "page only" and "layout only" are SvelteKit client navigations
// (__data.json with x-sveltekit-invalidated), as in the Dec 9 audit.
// Writes change the fixture, so they run after the reads, in a fixed order.
import fs from 'node:fs';
import { Client, rowOps, rowOpsDelta, signIn, sleep, stats } from './lib.mjs';

const args = process.argv.slice(2);
const [base, project, ownerFile] = args.filter((a) => !a.startsWith('--'));
const flag = (f) => args.includes(f);
const N = Number(args.find((a) => a.startsWith('--n='))?.slice(4) ?? 30);
const all = !flag('--reads') && !flag('--writes') && !flag('--signin');
const owner = JSON.parse(fs.readFileSync(ownerFile, 'utf8'));
const slug = 'long-spring';
const C = `/c/${slug}`;
const out = { base, project, startedAt: new Date().toISOString(), n: N, reads: {}, writes: {} };

const c = new Client(base);
// TOTP codes are single use per 30-second step: remember the last step used on this stack
const stepFile = `/tmp/cl-bench-step-${project}`;
let lastStep = Math.max(owner.lastStep ?? -1, fs.existsSync(stepFile) ? Number(fs.readFileSync(stepFile, 'utf8')) : -1);
const useStep = (s) => fs.writeFileSync(stepFile, String((lastStep = s)));
useStep((await signIn(c, owner.secret, lastStep)).step);

// fixed targets in every generated fixture
const ENTRY = 'gen-123';
const SAVE = 'gen-200';
const DIR = 'gen-5'; // d-gen-5: a second-level directory (slug gen-5)

async function series(label, path, opts = {}, n = N) {
	const first = await c.request(path, opts);
	if (first.status >= 400) throw new Error(`${label}: ${path} answered ${first.status}`);
	const ttfb = [];
	const total = [];
	for (let i = 0; i < n; i++) {
		const r = await c.request(path, opts);
		ttfb.push(r.ttfb);
		total.push(r.ms);
	}
	out.reads[label] = { path, status: first.status, bytes: first.bytes, firstMs: Math.round(first.ms * 10) / 10, ttfb: stats(ttfb), total: stats(total) };
}

const JSONA = { accept: '*/*' };
if (all || flag('--reads')) {
	await series('dashboard', C);
	await series('layout_only', `${C}/e/${ENTRY}/__data.json?x-sveltekit-invalidated=010`, JSONA);
	await series('directory_page', `${C}/w/${DIR}`);
	await series('directory_nav_page_only', `${C}/w/${DIR}/__data.json?x-sveltekit-invalidated=001`, JSONA);
	await series('world_page', `${C}/w`);
	await series('entry_page', `${C}/e/${ENTRY}`);
	await series('entry_nav_page_only', `${C}/e/${ENTRY}/__data.json?x-sveltekit-invalidated=001`, JSONA);
	await series('editor_page', `${C}/e/${ENTRY}/edit`);
	await series('directory_manager', `${C}/configuration/structure/directories`);
	await series('quick_search_json', `${C}/search.json?q=har`, JSONA);
	await series('api_health', '/api/health', JSONA);
	// the same layout and directory page in Player preview (GM reading as a player)
	const campaignId = JSON.parse(fs.readFileSync(ownerFile.replace(/owner\.json$/, 'seed.json'), 'utf8')).campaigns[0].id;
	c.cookies.set(`ledger_mode_${campaignId.replace(/[^a-z0-9_-]/gi, '')}`, 'player');
	await series('layout_only_player_preview', `${C}/e/${ENTRY}/__data.json?x-sveltekit-invalidated=010`, JSONA);
	await series('directory_page_player_preview', `${C}/w/${DIR}`);
	c.cookies.delete(`ledger_mode_${campaignId.replace(/[^a-z0-9_-]/gi, '')}`);
}

/** POST the in-page text save; alternate two texts so every save changes the entry. */
let flip = 0;
const saveText = (id) =>
	c.action(`${C}/e/${id}?/text`, { body: `## Benchmark text\n\nAlternating edit ${flip++ % 2 ? 'A' : 'B'} for the save benchmark.\n\nA second paragraph that stays the same.` });

if (all || flag('--writes')) {
	// in-page text saves
	const before = await rowOps(project);
	const ms = [];
	const SAVES = 10;
	for (let i = 0; i < SAVES; i++) {
		const r = await saveText(SAVE);
		if (r.json?.type !== 'success') throw new Error(`save: ${r.status} ${r.text.slice(0, 200)}`);
		ms.push(r.ms);
	}
	const delta = rowOpsDelta(before, await rowOps(project));
	out.writes.text_save = { entry: SAVE, ms: stats(ms), rowOpsTotal: delta, saves: SAVES };

	// health probes: idle, then while saves run back to back
	const probe = async (n) => {
		const t = [];
		for (let i = 0; i < n; i++) {
			t.push((await c.request('/api/health', JSONA)).ms);
			await sleep(20);
		}
		return t;
	};
	out.writes.health_idle = stats(await probe(100));
	let saving = true;
	let saves = 0;
	const loop = (async () => {
		while (saving) {
			await saveText(SAVE);
			saves++;
		}
	})();
	const busy = await probe(100);
	saving = false;
	await loop;
	out.writes.health_during_saves = { ...stats(busy), saves };

	// one save that crosses the 30-revision cap, on a gen-cap-N entry this stack hasn't saved yet
	const capFile = `/tmp/cl-bench-cap-${project}`;
	const capN = fs.existsSync(capFile) ? Number(fs.readFileSync(capFile, 'utf8')) : 0;
	fs.writeFileSync(capFile, String(capN + 1));
	const b2 = await rowOps(project);
	const cap = await saveText(`gen-cap-${capN}`);
	out.writes.revision_cap_save = { entry: `gen-cap-${capN}`, ms: Math.round(cap.ms * 10) / 10, rowOps: rowOpsDelta(b2, await rowOps(project)) };

	// new entries in a directory (each run adds 5 entries; later runs see them)
	const b3 = await rowOps(project);
	const cms = [];
	for (let i = 0; i < 5; i++) {
		const r = await c.action(`${C}/new`, { kind: 'article', name: `Bench created ${Date.now()}-${i}`, summary: 'Made by the benchmark.', body: 'Short body.', visibility: 'members', directoryId: 'd-gen-5' });
		if (r.json?.type !== 'redirect') throw new Error(`create: ${r.status} ${r.text.slice(0, 200)}`);
		cms.push(r.ms);
	}
	out.writes.create_entry = { ms: stats(cms), rowOpsTotal: rowOpsDelta(b3, await rowOps(project)), creates: 5 };
}

if (all || flag('--signin')) {
	// TOTP completion: one sign-in per 30-second step (codes are single use)
	const t = [];
	const pw = [];
	let rows = null;
	for (let i = 0; i < 3; i++) {
		const b = await rowOps(project);
		const s = await signIn(c, owner.secret, lastStep);
		useStep(s.step);
		t.push(s.totpMs);
		pw.push(s.passwordMs);
		if (i === 0) rows = rowOpsDelta(b, await rowOps(project));
	}
	out.writes.signin = { passwordStepMs: stats(pw), totpStepMs: stats(t), rowOpsFirst: rows };
}

console.log(JSON.stringify(out, null, 2));
