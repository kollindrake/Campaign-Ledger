import type { SceneArt } from '#lib/types';
import { rng, shade, uid } from './util';

// Layered landscape scenes on an 800×400 canvas, used for campaign covers,
// featured articles and locations. Each preset adds its own landmark
// silhouette so places are recognisable at a glance.

const W = 800;
const H = 400;

function ridge(r: () => number, base: number, amp: number, steps: number, fill: string): string {
	let d = `M0 ${H}L0 ${base}`;
	for (let i = 0; i <= steps; i++) {
		const x = (W / steps) * i;
		const y = base - r() * amp;
		d += `L${x.toFixed(0)} ${y.toFixed(0)}`;
	}
	return `<path d="${d}L${W} ${H}Z" fill="${fill}"/>`;
}

function skyline(r: () => number, base: number, fill: string, from = 0, to = W): string {
	let s = '';
	let x = from;
	while (x < to) {
		const w = 18 + r() * 34;
		const h = 30 + r() * 90;
		s += `<rect x="${x.toFixed(0)}" y="${(base - h).toFixed(0)}" width="${w.toFixed(0)}" height="${(h + 4).toFixed(0)}" fill="${fill}"/>`;
		if (r() > 0.7) s += `<path d="M${x + w / 2} ${base - h - 26}L${x + w / 2 - 6} ${base - h}H${x + w / 2 + 6}Z" fill="${fill}"/>`;
		if (r() > 0.75) s += `<circle cx="${x + w / 2}" cy="${base - h}" r="${w / 2.4}" fill="${fill}"/>`;
		x += w + r() * 6;
	}
	return s;
}

function windows(r: () => number, base: number, color: string): string {
	let s = '';
	for (let i = 0; i < 70; i++) {
		const x = r() * W;
		const y = base - 10 - r() * 90;
		s += `<rect x="${x.toFixed(0)}" y="${y.toFixed(0)}" width="3" height="4" fill="${color}" opacity="${(0.4 + r() * 0.6).toFixed(2)}"/>`;
	}
	return s;
}

function landmark(a: SceneArt, r: () => number): string {
	const mid = a.mid;
	const near = a.near;
	const glow = shade(a.sun, 0.3);
	switch (a.preset) {
		case 'river-city': {
			let s = skyline(r, 270, mid) + windows(r, 270, glow);
			s += `<rect x="0" y="268" width="${W}" height="132" fill="${shade(a.sky[1], -0.35)}"/>`;
			// bridge with arches
			s += `<path d="M0 252H800V266H0Z" fill="${near}"/>`;
			for (let i = 0; i < 6; i++) {
				const x = 40 + i * 130;
				s += `<path d="M${x} 266Q${x + 55} 214 ${x + 110} 266Z" fill="${shade(a.sky[1], -0.35)}"/><rect x="${x + 104}" y="252" width="12" height="60" fill="${near}"/>`;
			}
			for (let i = 0; i < 12; i++) s += `<path d="M${r() * W} ${300 + r() * 90}h${20 + r() * 60}" stroke="${glow}" stroke-opacity=".25" stroke-width="2"/>`;
			return s;
		}
		case 'parliament': {
			let s = skyline(r, 300, shade(mid, 0.08));
			s += `<path d="M250 300V210H550V300Z" fill="${mid}"/><path d="M330 210Q400 120 470 210Z" fill="${mid}"/><rect x="392" y="104" width="16" height="40" fill="${mid}"/><circle cx="400" cy="100" r="7" fill="${glow}"/>`;
			for (let i = 0; i < 12; i++) s += `<rect x="${264 + i * 23}" y="230" width="9" height="40" rx="4" fill="${glow}" opacity=".55"/>`;
			for (const x of [250, 538]) s += `<path d="M${x} 300V170H${x + 12}V300Z" fill="${mid}"/><path d="M${x - 2} 170L${x + 6} 140L${x + 14} 170Z" fill="${mid}"/>`;
			s += `<rect x="0" y="300" width="${W}" height="100" fill="${near}"/>`;
			s += `<path d="M0 300H800" stroke="${glow}" stroke-opacity=".3"/>`;
			return s;
		}
		case 'harbor':
		case 'lighthouse': {
			let s = `<rect x="0" y="280" width="${W}" height="120" fill="${shade(a.sky[1], -0.3)}"/>`;
			s += skyline(r, 282, mid, 0, 380) + windows(r, 282, glow).replace(/x="(\d+)"/g, (m, x) => (Number(x) > 380 ? 'x="-20"' : m));
			// ships
			for (const [x, sc] of [[470, 1], [600, 0.7], [700, 0.5]] as const) {
				s += `<g transform="translate(${x} 282) scale(${sc})"><path d="M-50 0H50L38 18H-38Z" fill="${near}"/><path d="M0 0V-90M-30 0V-60" stroke="${near}" stroke-width="4"/><path d="M4 -86Q40 -50 4 -10Z" fill="${shade(a.sun, 0.55)}" opacity=".85"/><path d="M-26 -56Q-4 -34 -26 -10Z" fill="${shade(a.sun, 0.55)}" opacity=".7"/></g>`;
			}
			if (a.preset === 'lighthouse') {
				s += `<path d="M720 282L730 150H750L760 282Z" fill="${near}"/><rect x="726" y="136" width="28" height="16" fill="${glow}"/><path d="M754 144L800 120V168Z" fill="${glow}" opacity=".35"/>`;
			}
			s += `<path d="M0 340Q200 326 400 340T800 340V400H0Z" fill="${near}"/>`;
			for (let i = 0; i < 14; i++) s += `<path d="M${r() * W} ${296 + r() * 40}h${14 + r() * 40}" stroke="${glow}" stroke-opacity=".3" stroke-width="2"/>`;
			return s;
		}
		case 'prairie': {
			let s = `<path d="M0 300Q200 280 400 296T800 288V400H0Z" fill="${mid}"/>`;
			// glass shards glinting
			for (let i = 0; i < 26; i++) {
				const x = r() * W;
				const y = 300 + r() * 80;
				s += `<path d="M${x} ${y}l${4 + r() * 8} -${8 + r() * 16}l${4 + r() * 6} ${8 + r() * 16}Z" fill="${glow}" opacity="${(0.3 + r() * 0.5).toFixed(2)}"/>`;
			}
			// wind engines
			for (const [x, h] of [[160, 120], [250, 90], [620, 140]] as const) {
				s += `<path d="M${x - 5} 300L${x - 2} ${300 - h}H${x + 2}L${x + 5} 300Z" fill="${near}"/>`;
				for (let k = 0; k < 4; k++) s += `<path d="M${x} ${300 - h}l-4 -38l8 0Z" fill="${near}" transform="rotate(${k * 90 + 20} ${x} ${300 - h})"/>`;
			}
			s += `<path d="M0 360Q300 340 520 362T800 352V400H0Z" fill="${near}"/>`;
			// caravan wagon
			s += `<g transform="translate(420 344)"><path d="M0 0Q26 -36 52 0Z" fill="${shade(a.sun, 0.5)}"/><rect x="-4" y="-2" width="60" height="8" fill="${near}"/><circle cx="8" cy="8" r="7" fill="none" stroke="${shade(a.sun, 0.5)}" stroke-width="2"/><circle cx="44" cy="8" r="7" fill="none" stroke="${shade(a.sun, 0.5)}" stroke-width="2"/></g>`;
			return s;
		}
		case 'canyon': {
			let s = `<path d="M0 400V150L90 160L120 220L200 230L230 400Z" fill="${mid}"/><path d="M800 400V130L690 150L660 210L590 222L560 400Z" fill="${mid}"/>`;
			s += `<path d="M230 400L260 300H540L560 400Z" fill="${near}"/>`;
			s += `<path d="M300 400Q390 330 400 300Q410 330 500 400Z" fill="${shade(a.sky[0], 0.2)}" opacity=".5"/>`;
			return s;
		}
		case 'observatory': {
			let s = ridge(r, 300, 40, 10, mid);
			s += `<path d="M330 300V230H470V300Z" fill="${near}"/><path d="M330 232Q400 160 470 232Z" fill="${near}"/><path d="M396 176L460 130L466 138L404 186Z" fill="${near}"/><rect x="380" y="250" width="40" height="50" fill="${glow}" opacity=".6"/>`;
			s += `<rect x="0" y="300" width="${W}" height="100" fill="${near}"/>`;
			return s;
		}
		case 'rail': {
			let s = ridge(r, 290, 60, 14, mid);
			s += `<rect x="0" y="300" width="${W}" height="100" fill="${near}"/><path d="M0 318H800" stroke="${shade(a.sun, 0.4)}" stroke-width="3"/>`;
			s += `<g transform="translate(180 316)"><rect x="0" y="-48" width="120" height="40" rx="6" fill="${shade(near, 0.15)}"/><rect x="128" y="-40" width="90" height="32" rx="4" fill="${shade(near, 0.15)}"/><rect x="226" y="-40" width="90" height="32" rx="4" fill="${shade(near, 0.15)}"/><rect x="88" y="-74" width="16" height="28" fill="${shade(near, 0.15)}"/>`;
			for (let i = 0; i < 9; i++) s += `<rect x="${140 + i * 20 + (i > 3 ? 12 : 0)}" y="-34" width="10" height="10" fill="${glow}" opacity=".8"/>`;
			for (const x of [16, 52, 88, 150, 196, 240, 290]) s += `<circle cx="${x}" cy="-4" r="9" fill="${near}" stroke="${shade(a.sun, 0.4)}" stroke-width="2"/>`;
			s += `</g>`;
			for (let i = 0; i < 6; i++) s += `<circle cx="${270 - i * 24}" cy="${230 - i * 16}" r="${12 + i * 6}" fill="#fff" opacity="${(0.25 - i * 0.03).toFixed(2)}"/>`;
			return s;
		}
	}
}

export function sceneSvg(a: SceneArt, label: string): string {
	const id = uid('s', a);
	const r = rng(a.seed ?? a.preset + a.sun);
	let stars = '';
	const dark = a.sky[0].replace('#', '').match(/../g)!.reduce((t, h) => t + parseInt(h, 16), 0) < 220;
	if (dark)
		for (let i = 0; i < 60; i++)
			stars += `<circle cx="${(r() * W).toFixed(0)}" cy="${(r() * 200).toFixed(0)}" r="${(r() * 1.4 + 0.3).toFixed(1)}" fill="#fff" opacity="${(0.3 + r() * 0.6).toFixed(2)}"/>`;
	const sunX = 140 + r() * 520;
	const parts = [
		`<defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${a.sky[0]}"/><stop offset="1" stop-color="${a.sky[1]}"/></linearGradient><radialGradient id="${id}s"><stop offset="0" stop-color="${a.sun}" stop-opacity=".9"/><stop offset="1" stop-color="${a.sun}" stop-opacity="0"/></radialGradient></defs>`,
		`<rect width="${W}" height="${H}" fill="url(#${id})"/>`,
		stars,
		`<circle cx="${sunX.toFixed(0)}" cy="150" r="120" fill="url(#${id}s)" opacity=".5"/><circle cx="${sunX.toFixed(0)}" cy="150" r="34" fill="${a.sun}"/>`,
		ridge(r, 250, 70, 16, a.far),
		landmark(a, r)
	];
	return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice" role="img" aria-label="${label}"><title>${label}</title>${parts.join('')}</svg>`;
}
