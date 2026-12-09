// Deterministic benchmark fixtures, inflated from the seeded demo export
// (bench/seed.mjs + `ledger export-json`). Same inputs, same output, byte for
// byte: a linear congruential generator with a fixed seed drives every
// choice, and every timestamp is counted back from one fixed instant.
//
// Usage: node bench/gen.mjs SEED.json OUT.json ENTRIES AUDIT
//   ENTRIES  generated entries on top of the demo's 13 (e.g. 500, 3000, 10000)
//   AUDIT    short (the seed's own few events) or full (20,000 events, the cap)
//
// Shape (matches the Dec 9 audit's fixtures, plus a few cases it lacked):
//   114 directories: the demo's 6 top-level, 6 under each, 2 under each of
//     those. One in 12 below the top is GM only, one is archived (players
//     lose everything under them).
//   Entries: two generated words as the name; ~1 in 40 shares a name with an
//     earlier entry, ~1 in 30 has an accented or punctuated name. Body: a
//     heading and 7 paragraphs; ~half the sentences reference another entry.
//     15% GM only; 1 in 20 has a parent page in the same directory.
//   Relations: ~1.3 per entry, 20% GM only. Revisions: 1 to 7 per entry,
//     older than the 10-minute coalescing window.
//   Revision cap case: entries `gen-cap-0` to `gen-cap-9` have exactly 30
//     revisions (the cap), the newest equal to the current text, so the next
//     save of each crosses the cap.
import fs from 'node:fs';
import crypto from 'node:crypto';

const [seedFile, out, nRaw, audit = 'short'] = process.argv.slice(2);
const N = Number(nRaw);
if (!seedFile || !out || !Number.isInteger(N) || !['short', 'full'].includes(audit)) throw new Error('usage: gen.mjs SEED.json OUT.json ENTRIES short|full');

const data = JSON.parse(fs.readFileSync(seedFile, 'utf8'));
const campaign = data.campaigns[0];
const worldId = campaign.worldId;
const owner = data.users.find((u) => u.systemRole === 'campaign_owner');
const T0 = Date.parse('2026-12-01T12:00:00.000Z');
const iso = (msBefore) => new Date(T0 - msBefore).toISOString();
const MIN = 60_000;
const DAY = 86_400_000;

let s = 42 + N;
const rnd = () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648);
const int = (n) => Math.floor(rnd() * n);
const pick = (a) => a[int(a.length)];

const SYL = ['an', 'bel', 'cor', 'dra', 'el', 'fen', 'gar', 'hal', 'is', 'jor', 'kel', 'lun', 'mor', 'nes', 'or', 'pra', 'quel', 'ros', 'sar', 'tor', 'ul', 'ven', 'wyn', 'yr', 'zan'];
const word = () => {
	const w = Array.from({ length: 2 + int(2) }, () => pick(SYL)).join('');
	return w[0].toUpperCase() + w.slice(1);
};
const ODD = ['Árpád', 'Éva', 'Ödön', 'Zoë', "O'Brien", 'de la Cruz', 'ábel', 'ÉVA', 'Saint-Just', 'zoe', 'Mc Gill', '“Quoted”'];
const WORDS = 'river lock barge charter clause vote wire signal gorge harbour tower ledger treaty pilot shoal delta canton'.split(' ');
const sentence = () => {
	const w = Array.from({ length: 8 + int(8) }, () => pick(WORDS));
	w[0] = w[0][0].toUpperCase() + w[0].slice(1);
	return w.join(' ') + '. ';
};

// ---------- directories ----------
const tops = data.directories.filter((d) => d.worldId === worldId && !d.parentId).sort((a, b) => a.order - b.order);
const dirs = [...tops];
let dn = 0;
const mkDir = (parent, i, j) => {
	const id = `d-gen-${dn++}`;
	const name = `${word()} ${parent.name.split(' ')[0]} ${i + 1}${j === undefined ? '' : '.' + (j + 1)}`;
	return {
		...structuredClone(tops[0]),
		id,
		parentId: parent.id,
		name,
		slug: id.slice(2),
		icon: 'folder',
		order: j ?? i,
		defaultKind: null,
		visibility: 'members',
		archivedAt: null,
		createdAt: iso(90 * DAY),
		updatedAt: iso(90 * DAY),
		updatedBy: owner.id
	};
};
let k = 0;
for (const t of tops)
	for (let i = 0; i < 6; i++) {
		const c = mkDir(t, i);
		if (++k % 12 === 0) c.visibility = 'gm';
		dirs.push(c);
		for (let j = 0; j < 2; j++) {
			const g = mkDir(c, i, j);
			if (++k % 12 === 0) g.visibility = 'gm';
			dirs.push(g);
		}
	}
dirs.find((d) => d.parentId && d.visibility === 'members' && dirs.some((x) => x.parentId === d.id)).archivedAt = iso(5 * DAY);
data.directories.push(...dirs.filter((d) => !tops.includes(d)));
const fileable = data.directories.filter((d) => d.worldId === worldId);

// ---------- entries ----------
const kinds = ['character', 'location', 'faction', 'article'];
const proto = Object.fromEntries(kinds.map((kd) => [kd, data.entries.find((e) => e.kind === kd)]));
const ids = Array.from({ length: N }, (_, i) => `gen-${i}`);
const names = [];
const ref = (id) => ({ type: 'ref', attrs: { label: null, entryId: id } });
const bodyFor = (i) => {
	const content = [{ type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: `${names[i]} in brief` }] }];
	for (let p = 0; p < 7; p++) {
		const para = [];
		for (let q = 0; q < 3; q++) {
			para.push({ type: 'text', text: sentence() });
			if (rnd() < 0.5) para.push(ref(ids[int(N)]), { type: 'text', text: ' ' });
		}
		content.push({ type: 'paragraph', content: para });
	}
	return { type: 'doc', content };
};
const entries = [];
for (let i = 0; i < N; i++) {
	const kind = pick(kinds);
	const r = rnd();
	names[i] = r < 0.025 && i > 0 ? names[int(i)] : r < 0.06 ? `${pick(ODD)} ${word()}` : `${word()} ${word()}`;
	const dir = rnd() < 0.05 ? null : pick(fileable);
	const created = iso((60 + int(300)) * DAY);
	const updated = iso((1 + int(59)) * DAY);
	const e = {
		...structuredClone(proto[kind]),
		id: ids[i],
		worldId,
		campaignId: null,
		slug: `gen-${i}`,
		directoryId: dir?.id ?? null,
		parentId: null,
		order: undefined,
		templateId: null,
		name: names[i],
		summary: sentence().trim(),
		visibility: rnd() < 0.15 ? 'gm' : 'members',
		deletedAt: null,
		tags: [],
		createdAt: created,
		updatedAt: updated,
		updatedBy: owner.id
	};
	delete e.order;
	entries.push(e);
}
for (let i = 0; i < N; i++) entries[i].body = bodyFor(i);
// parent pages inside the same directory (1 in 20)
for (let i = 1; i < N; i++) {
	if (rnd() >= 0.05) continue;
	const sib = entries.slice(0, i).filter((x) => x.directoryId === entries[i].directoryId && !x.parentId);
	if (sib.length) entries[i].parentId = pick(sib).id;
}
data.entries.push(...entries);

// ---------- relations ----------
const nRel = Math.round(N * 1.3);
for (let i = 0; i < nRel; i++) {
	const a = ids[int(N)];
	let b = ids[int(N)];
	if (a === b) b = ids[(Number(a.slice(4)) + 1) % N];
	data.relations.push({
		id: `rel-gen-${i}`,
		worldId,
		campaignId: null,
		fromId: a,
		toId: b,
		label: pick(['owes money to', 'serves', 'distrusts', 'knows', 'trades with']),
		reverseLabel: null,
		tone: pick(['ally', 'neutral', 'rival']),
		visibility: rnd() < 0.2 ? 'gm' : 'members',
		typeId: null,
		description: '',
		metadata: {},
		createdAt: iso(30 * DAY),
		updatedAt: iso(30 * DAY),
		updatedBy: owner.id
	});
}

// ---------- revisions ----------
const pushRevs = (e, count) => {
	for (let n = 1; n <= count; n++) {
		const last = n === count;
		data.revisions.push({
			id: `rev-${e.id}-${n}`,
			worldId,
			entryId: e.id,
			number: n,
			name: e.name,
			summary: last ? e.summary : `${e.summary} (draft ${n})`,
			body: structuredClone(e.body),
			createdAt: last ? e.updatedAt : iso((count - n + 60) * DAY + int(DAY)),
			createdBy: owner.id
		});
	}
};
for (const e of entries) pushRevs(e, 1 + int(7));
// ten, so each run on a stack can cross the cap once on an entry not used before
for (let i = 0; i < 10; i++) {
	const cap = { ...structuredClone(entries[i]), id: `gen-cap-${i}`, slug: `gen-cap-${i}`, name: `Revision Cap Example ${i}`, directoryId: fileable[1].id, visibility: 'members', parentId: null };
	data.entries.push(cap);
	pushRevs(cap, 30);
}

// ---------- audit log ----------
if (audit === 'full') {
	const keep = data.auditLog;
	const n = 20_000 - keep.length;
	const gen = Array.from({ length: n }, (_, i) => ({
		id: `a-gen-${String(i).padStart(5, '0')}`,
		at: iso((n - i) * 2 * MIN),
		actorId: owner.id,
		actorName: owner.name,
		actorRole: 'campaign_owner',
		action: 'auth.signed-in',
		targetId: owner.id,
		targetName: owner.name,
		detail: 'password',
		ip: '172.18.0.1'
	}));
	data.auditLog = [...gen, ...keep];
}
data.sessions = [];
data.authThrottles = [];

const text = JSON.stringify(data);
fs.writeFileSync(out, text);
const counts = Object.fromEntries(Object.entries(data).filter(([, v]) => Array.isArray(v)).map(([key, v]) => [key, v.length]));
const meta = { file: out, entries: N, audit, sha256: crypto.createHash('sha256').update(text).digest('hex'), bytes: Buffer.byteLength(text), counts };
fs.writeFileSync(out.replace(/\.json$/, '.meta.json'), JSON.stringify(meta, null, 2));
console.log(JSON.stringify({ entries: counts.entries, directories: counts.directories, relations: counts.relations, revisions: counts.revisions, auditLog: counts.auditLog, sha256: meta.sha256.slice(0, 12) }));
