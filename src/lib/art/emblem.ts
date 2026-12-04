import type { EmblemArt } from '#lib/types';
import { shade, uid } from './util';

// Heraldic-style emblems on a 100×100 field, used as thumbnails for factions,
// articles and other non-person entries.

function star(cx: number, cy: number, r: number, points = 5, inner = 0.42): string {
	let d = '';
	for (let i = 0; i < points * 2; i++) {
		const rr = i % 2 ? r * inner : r;
		const a = (Math.PI / points) * i - Math.PI / 2;
		d += `${i ? 'L' : 'M'}${(cx + Math.cos(a) * rr).toFixed(1)} ${(cy + Math.sin(a) * rr).toFixed(1)}`;
	}
	return d + 'Z';
}

function charge(e: EmblemArt): string {
	const c = e.chargeColor;
	const k = shade(c, -0.35);
	switch (e.charge) {
		case 'star':
			return `<path d="${star(50, 52, 24)}" fill="${c}"/>`;
		case 'sun': {
			let s = `<circle cx="50" cy="50" r="14" fill="${c}"/>`;
			for (let i = 0; i < 12; i++) {
				const a = (Math.PI / 6) * i;
				s += `<path d="M${50 + Math.cos(a) * 18} ${50 + Math.sin(a) * 18}L${50 + Math.cos(a) * 28} ${50 + Math.sin(a) * 28}" stroke="${c}" stroke-width="4" stroke-linecap="round"/>`;
			}
			return s;
		}
		case 'gear': {
			let s = '';
			for (let i = 0; i < 8; i++) s += `<rect x="45" y="20" width="10" height="12" rx="2" fill="${c}" transform="rotate(${i * 45} 50 50)"/>`;
			return s + `<circle cx="50" cy="50" r="19" fill="${c}"/><circle cx="50" cy="50" r="7" fill="${k}"/>`;
		}
		case 'anchor':
			return `<g stroke="${c}" stroke-width="6" fill="none" stroke-linecap="round"><circle cx="50" cy="26" r="6"/><path d="M50 32V76M36 44H64M26 62Q30 78 50 78Q70 78 74 62"/></g>`;
		case 'wheel': {
			let s = `<circle cx="50" cy="50" r="24" stroke="${c}" stroke-width="6" fill="none"/><circle cx="50" cy="50" r="6" fill="${c}"/>`;
			for (let i = 0; i < 6; i++) s += `<path d="M50 50L50 26" stroke="${c}" stroke-width="4" transform="rotate(${i * 60} 50 50)"/>`;
			return s;
		}
		case 'tower':
			return `<path d="M34 80V40H38V32H44V40H48V32H52V40H56V32H62V40H66V80Z" fill="${c}"/><path d="M45 80V64Q50 56 55 64V80Z" fill="${k}"/>`;
		case 'lamp':
			return `<path d="M42 30H58L62 36H38Z" fill="${c}"/><path d="M40 38H60L56 66H44Z" fill="${c}" opacity=".85"/><path d="M46 44H54L52 60H48Z" fill="#fff3c4"/><path d="M38 68H62V74H38ZM50 22V30" stroke="${c}" stroke-width="3" fill="${c}"/>`;
		case 'wave':
			return `<path d="M18 46Q26 36 34 46T50 46T66 46T82 46M18 60Q26 50 34 60T50 60T66 60T82 60" stroke="${c}" stroke-width="6" fill="none" stroke-linecap="round"/>`;
		case 'bell':
			return `<path d="M50 22C38 22 34 34 34 46C34 58 28 64 24 70H76C72 64 66 58 66 46C66 34 62 22 50 22Z" fill="${c}"/><circle cx="50" cy="76" r="6" fill="${c}"/>`;
		case 'key':
			return `<circle cx="34" cy="50" r="13" stroke="${c}" stroke-width="6" fill="none"/><path d="M47 50H82M70 50V62M78 50V58" stroke="${c}" stroke-width="6" stroke-linecap="round"/>`;
		case 'book':
			return `<path d="M50 30Q38 24 22 28V74Q38 70 50 76Q62 70 78 74V28Q62 24 50 30Z" fill="${c}"/><path d="M50 30V76" stroke="${k}" stroke-width="2.5"/>`;
		case 'rail':
			return `<path d="M30 80L44 20M70 80L56 20" stroke="${c}" stroke-width="5" stroke-linecap="round"/><path d="M33 68H67M37 52H63M41 36H59" stroke="${c}" stroke-width="5" stroke-linecap="round"/>`;
		case 'wing':
			return `<path d="M24 64C28 40 46 30 74 28C66 34 64 38 70 40C60 42 58 46 64 48C54 50 52 54 58 56C46 58 38 62 24 64Z" fill="${c}"/>`;
	}
}

export function emblemSvg(e: EmblemArt, label: string): string {
	const id = uid('e', e);
	const [a, b = shade(a, -0.3), c = shade(a, 0.4)] = e.field;
	let field = `<rect width="100" height="100" fill="${a}"/>`;
	switch (e.division) {
		case 'pale':
			field += `<rect x="33.3" width="33.4" height="100" fill="${b}"/>`;
			break;
		case 'fess':
			field += `<rect y="33.3" width="100" height="33.4" fill="${b}"/><rect y="66.7" width="100" height="33.3" fill="${c}"/>`;
			break;
		case 'bend':
			field += `<path d="M0 0H30L100 70V100H70L0 30Z" fill="${b}"/>`;
			break;
		case 'quarter':
			field += `<rect x="50" width="50" height="50" fill="${b}"/><rect y="50" width="50" height="50" fill="${b}"/>`;
			break;
		case 'chevron':
			field += `<path d="M0 100L50 50L100 100V76L50 26L0 76Z" fill="${b}"/>`;
			break;
		case 'bordure':
			field += `<rect x="9" y="9" width="82" height="82" fill="none" stroke="${b}" stroke-width="8"/>`;
			break;
	}
	return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" role="img" aria-label="${label}"><title>${label}</title><defs><radialGradient id="${id}" cx=".35" cy=".3" r=".9"><stop offset="0" stop-color="#fff" stop-opacity=".22"/><stop offset="1" stop-color="#000" stop-opacity=".18"/></radialGradient></defs>${field}${charge(e)}<rect width="100" height="100" fill="url(#${id})"/></svg>`;
}
