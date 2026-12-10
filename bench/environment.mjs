// What a run measured: commit, image ids, PostgreSQL version, host CPU, RAM,
// storage, Docker, container limits, and each fixture's exact counts and hash.
// Usage: node bench/environment.mjs TAG FIXTURE_DIR
import fs from 'node:fs';
import os from 'node:os';
import { execSync } from 'node:child_process';

const [tag, dir] = process.argv.slice(2);
const sh = (c) => {
	try {
		return execSync(c, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
	} catch {
		return null;
	}
};
const fixtures = {};
for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.meta.json')).sort()) {
	const m = JSON.parse(fs.readFileSync(`${dir}/${f}`, 'utf8'));
	fixtures[f.replace('.meta.json', '')] = {
		sha256: m.sha256,
		bytes: m.bytes,
		entries: m.counts.entries,
		directories: m.counts.directories,
		relations: m.counts.relations,
		revisions: m.counts.revisions,
		auditLog: m.counts.auditLog
	};
}
console.log(
	JSON.stringify(
		{
			measuredAt: new Date().toISOString(),
			commit: sh(`git rev-parse ${tag}`) ?? tag,
			mode: process.env.BENCH_NATIVE ? 'native (Node process + PostgreSQL container)' : 'docker compose',
			images: process.env.BENCH_NATIVE ? { db: process.env.BENCH_PG_IMAGE || 'postgres:17.12-alpine' } : { app: sh(`docker image inspect -f '{{.Id}}' cl-bench:${tag}`), db: sh(`docker image inspect -f '{{.Id}}' cl-bench:db-${tag}`) },
			postgres: process.env.BENCH_NATIVE ? sh(`docker run --rm --entrypoint postgres ${process.env.BENCH_PG_IMAGE || 'postgres:17.12-alpine'} --version`) : sh(`docker run --rm --entrypoint postgres cl-bench:db-${tag} --version`),
			node: process.env.BENCH_NATIVE ? process.version : sh(`docker run --rm --entrypoint node cl-bench:${tag} --version`),
			host: {
				cpu: os.cpus()[0]?.model,
				cpus: os.cpus().length,
				ramGiB: Math.round((os.totalmem() / 2 ** 30) * 10) / 10,
				kernel: os.release(),
				docker: sh(`docker version -f '{{.Server.Version}}'`),
				cgroup: sh(`docker info -f '{{.CgroupVersion}}'`),
				storageDriver: sh(`docker info -f '{{.Driver}}'`),
				dockerRootFs: sh(`df -T "$(docker info -f '{{.DockerRootDir}}')" | tail -1 | awk '{print $2}'`)
			},
			limits: {
				appCpus: process.env.BENCH_APP_CPUS || 'none',
				appMem: process.env.BENCH_APP_MEM || 'none',
				dbCpus: process.env.BENCH_DB_CPUS || 'none',
				dbMem: process.env.BENCH_DB_MEM || 'none'
			},
			samples: { warmReads: Number(process.env.BENCH_N || 30), saves: 10, healthProbes: 100, creates: 5, signIns: 3 },
			fixtures
		},
		null,
		2
	)
);
