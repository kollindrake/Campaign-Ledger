// Markdown tables from one or more result folders (bench/results/LABEL).
// One folder: that run. Two or more: side by side, with the change from the first to the last.
// Usage: node bench/report.mjs DIR [DIR ...]
import fs from 'node:fs';
import path from 'node:path';

const dirs = process.argv.slice(2);
if (!dirs.length) throw new Error('usage: report.mjs DIR [DIR ...]');
const labels = dirs.map((d) => path.basename(d));
const read = (d, f) => (fs.existsSync(path.join(d, f)) ? fs.readFileSync(path.join(d, f), 'utf8') : null);
const json = (d, f) => {
	const t = read(d, f);
	return t ? JSON.parse(t) : null;
};
// sizes the last run measured (a comparison is about it), or every size for a single run
const sizesIn = (d) => fs.readdirSync(d).filter((f) => /^\d+-full\.json$/.test(f)).map((f) => Number(f.split('-')[0]));
const sizes = [...new Set(sizesIn(dirs.at(-1)))].sort((a, b) => a - b);
const fmt = (x) => (x === null || x === undefined ? '–' : x >= 100 ? String(Math.round(x)) : String(x));
const kb = (b) => (b === undefined ? '–' : b >= 1e6 ? `${(b / 1e6).toFixed(2)} MB` : `${Math.round(b / 1000)} KB`);
const change = (a, b) => (a && b ? `${b < a ? '−' : '+'}${Math.abs(Math.round((1 - b / a) * -100))}%` : '–');
const many = dirs.length > 1;
const lines = [];
const row = (cells) => lines.push(`| ${cells.join(' | ')} |`);
const head = (cells) => {
	row(cells);
	row(cells.map(() => '---'));
};
const total = (ops) => Object.values(ops ?? {}).reduce((n, o) => n + o.ins + o.upd + o.del, 0);
const opsText = (ops, per = 1) =>
	Object.entries(ops ?? {})
		.map(([t, o]) => `${t} ${[o.ins && `+${Math.round(o.ins / per)}`, o.upd && `~${Math.round(o.upd / per)}`, o.del && `−${Math.round(o.del / per)}`].filter(Boolean).join('/')}`)
		.join(', ') || 'none';

const env = json(dirs[0], 'environment.json');
if (env) {
	lines.push(`Commit ${labels.map((l, i) => `${l}: \`${(json(dirs[i], 'environment.json')?.commit ?? '?').slice(0, 7)}\``).join(', ')}. Host: ${env.host.cpus} × ${env.host.cpu}, ${env.host.ramGiB} GiB RAM, Docker ${env.host.docker} (cgroup v${env.host.cgroup}, ${env.host.storageDriver} on ${env.host.dockerRootFs}). ${env.postgres}; Node ${env.node}. Container limits: app ${env.limits.appCpus} CPU / ${env.limits.appMem}, db ${env.limits.dbCpus} CPU / ${env.limits.dbMem}.`, '');
}

for (const n of sizes) {
	const runs = dirs.map((d) => json(d, `${n}-full.json`));
	const short = dirs.map((d) => json(d, `${n}-short.json`));
	const fx = env?.fixtures?.[`e${n}-full`];
	lines.push(`### ${n.toLocaleString('en')} generated entries${fx ? ` (${fx.entries.toLocaleString('en')} entries, ${fx.relations.toLocaleString('en')} relations, ${fx.revisions.toLocaleString('en')} revisions)` : ''}`, '');
	lines.push('Server time to last byte, warm, median (p95) ms, as the Owner; size is the uncompressed response.', '');
	head(['Read', ...labels.map((l) => `${l}`), ...(many ? ['change (median)'] : []), 'size']);
	for (const k of Object.keys(runs.find(Boolean)?.reads ?? {})) {
		const v = runs.map((r) => r?.reads?.[k]);
		row([k.replace(/_/g, ' '), ...v.map((x) => (x ? `${fmt(x.total.median)} (${fmt(x.total.p95)})` : '–')), ...(many ? [change(v[0]?.total.median, v.at(-1)?.total.median)] : []), many ? v.map((x) => kb(x?.bytes)).join(' → ') : kb(v[0]?.bytes)]);
	}
	lines.push('');
	head(['Write', ...labels.map((l) => `${l}`), 'rows written (last run)']);
	const w = (r) => r?.writes ?? {};
	const pick = (rs, f) => rs.map((r) => f(w(r)));
	for (const [name, rs] of [
		['full audit log', runs],
		['short audit log', short]
	]) {
		row([`text save, ${name}, median (p95) ms`, ...pick(rs, (x) => (x.text_save ? `${fmt(x.text_save.ms.median)} (${fmt(x.text_save.ms.p95)})` : '–')), opsText(w(rs.at(-1)).text_save?.rowOpsTotal, w(rs.at(-1)).text_save?.saves ?? 1) + ' per save']);
		row([`create entry, ${name}, median ms`, ...pick(rs, (x) => fmt(x.create_entry?.ms.median)), opsText(w(rs.at(-1)).create_entry?.rowOpsTotal, 5) + ' per create']);
		row([`save crossing the revision cap, ${name}, ms`, ...pick(rs, (x) => fmt(x.revision_cap_save?.ms)), `${opsText(w(rs.at(-1)).revision_cap_save?.rowOps)} (${total(w(rs.at(-1)).revision_cap_save?.rowOps)} rows)`]);
		row([`sign-in TOTP step, ${name}, median ms`, ...pick(rs, (x) => fmt(x.signin?.totpStepMs.median)), `${opsText(w(rs.at(-1)).signin?.rowOpsFirst)} (${total(w(rs.at(-1)).signin?.rowOpsFirst)} rows)`]);
		row([`/api/health during saves, ${name}, median / p95 ms`, ...pick(rs, (x) => (x.health_during_saves ? `${fmt(x.health_during_saves.median)} / ${fmt(x.health_during_saves.p95)}` : '–')), `idle: ${pick(rs, (x) => fmt(x.health_idle?.median)).join(', ')} ms median`]);
	}
	lines.push('');
	const cold = dirs.map((d) => read(d, `cold-${n}.txt`)?.trim().split('\n').map(Number));
	const mem = (d, f) => read(d, f)?.trim().split('\n').find((l) => l.includes('campaign-ledger'))?.split(' ')[1];
	head(['Startup and memory', ...labels]);
	row(['app restart to /api/ready, s (3 runs)', ...cold.map((c) => (c ? c.map((x) => x.toFixed(2)).join(', ') : '–'))]);
	row(['app memory after start', ...dirs.map((d) => mem(d, `mem-${n}-start.txt`) ?? '–')]);
	row(['app memory after the run', ...dirs.map((d) => mem(d, `mem-${n}-after.txt`) ?? '–')]);
	lines.push('');
}
console.log(lines.join('\n'));
