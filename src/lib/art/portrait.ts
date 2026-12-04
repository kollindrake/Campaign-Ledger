import type { PortraitArt } from '#lib/types';
import { shade, uid } from './util';

// Illustrated bust portraits on a 200×200 canvas. Faces sit in the upper
// middle (eyes at y≈92), so a square crop or a slightly wide crop both keep the
// face readable. Every feature is a separate layer so eight characters can be
// told apart by silhouette alone (hair, hat, collar) as well as by colour.

const HEAD = { cx: 100, cy: 92, rx: 33, ry: 41 };

function hairBack(p: PortraitArt): string {
	const h = p.hair;
	switch (p.hairStyle) {
		case 'long':
			return `<path d="M62 92C56 50 80 38 100 38C122 38 144 50 138 92L146 172C132 180 118 164 116 142L84 142C82 164 68 180 54 172Z" fill="${h}"/>`;
		case 'braid': {
			let s = `<path d="M64 92C58 52 80 40 100 40C122 40 142 52 136 92L132 120L70 120Z" fill="${h}"/>`;
			for (let i = 0; i < 6; i++) {
				const y = 118 + i * 13;
				s += `<ellipse cx="${138 - i * 1.5}" cy="${y}" rx="${9 - i * 0.6}" ry="8" fill="${i % 2 ? shade(h, -0.12) : h}"/>`;
			}
			return s;
		}
		case 'bun':
			return `<circle cx="100" cy="40" r="17" fill="${h}"/><circle cx="100" cy="40" r="17" fill="none" stroke="${shade(h, -0.25)}" stroke-width="1.5" stroke-dasharray="4 5"/>`;
		case 'bob':
			return `<path d="M62 94C56 52 80 40 100 40C120 40 144 52 138 94L142 128C132 132 126 130 122 118L78 118C74 130 68 132 58 128Z" fill="${h}"/>`;
		case 'curls': {
			let s = '';
			const pts = 13;
			for (let i = 0; i < pts; i++) {
				const a = Math.PI * (0.98 + (i / (pts - 1)) * 1.04);
				const x = 100 + Math.cos(a) * 42;
				const y = 86 + Math.sin(a) * 48;
				s += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${i % 2 ? 13 : 15}" fill="${i % 2 ? shade(h, -0.1) : h}"/>`;
			}
			// side curls down to jaw
			s += `<circle cx="61" cy="104" r="11" fill="${h}"/><circle cx="139" cy="104" r="11" fill="${h}"/><circle cx="63" cy="120" r="9" fill="${shade(h, -0.1)}"/><circle cx="137" cy="120" r="9" fill="${shade(h, -0.1)}"/>`;
			return s;
		}
		default:
			return '';
	}
}

function hairFront(p: PortraitArt): string {
	const h = p.hair;
	const d = shade(h, -0.22);
	switch (p.hairStyle) {
		case 'crop':
			return `<path d="M66 90C62 58 82 44 100 44C120 44 138 58 134 90C130 72 118 62 100 62C84 62 70 72 66 90Z" fill="${h}"/><path d="M80 52C90 47 112 47 122 53" stroke="${d}" stroke-width="2" fill="none" stroke-linecap="round"/>`;
		case 'swept':
			return `<path d="M64 94C58 56 86 40 108 42C130 44 142 62 135 92C130 72 116 60 94 66C80 70 70 80 64 94Z" fill="${h}"/><path d="M92 50C104 46 122 50 130 62M86 58C100 52 116 54 126 64" stroke="${d}" stroke-width="2" fill="none" stroke-linecap="round"/>`;
		case 'long':
		case 'braid':
			return `<path d="M66 92C62 56 84 44 100 46C116 44 138 56 134 92C126 68 112 58 100 58C88 58 74 68 66 92Z" fill="${h}"/><path d="M100 47L100 58" stroke="${d}" stroke-width="2"/>`;
		case 'bun':
			return `<path d="M66 90C62 58 82 46 100 46C118 46 138 58 134 90C128 70 116 60 100 60C84 60 72 70 66 90Z" fill="${h}"/><path d="M76 70C84 58 96 54 100 54M124 70C116 58 104 54 100 54" stroke="${d}" stroke-width="1.8" fill="none"/>`;
		case 'bob':
			return `<path d="M66 86C64 56 84 46 100 46C118 46 136 56 134 86L124 78L112 80L100 77L88 80L76 78Z" fill="${h}"/>`;
		case 'curls': {
			let s = '';
			for (let i = 0; i < 7; i++) {
				const x = 74 + i * 8.7;
				const y = 58 - Math.sin((i / 6) * Math.PI) * 8;
				s += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="9" fill="${i % 2 ? h : shade(h, 0.08)}"/>`;
			}
			return s;
		}
		case 'mohawk':
			return `<path d="M68 86C66 64 80 52 100 50C120 52 134 64 132 86C122 70 112 64 100 64C88 64 78 70 68 86Z" fill="${h}" opacity=".35"/><path d="M90 66C88 40 94 22 100 18C106 22 112 40 110 66Z" fill="${h}"/><path d="M100 22L100 64" stroke="${d}" stroke-width="2"/>`;
		case 'bald':
			return `<path d="M78 58C86 52 100 50 112 53" stroke="#fff" stroke-opacity=".28" stroke-width="4" fill="none" stroke-linecap="round"/><path d="M67 96C66 86 67 80 69 76M133 96C134 86 133 80 131 76" stroke="${h}" stroke-width="5" stroke-linecap="round"/>`;
	}
}

function collar(p: PortraitArt, skin: string): string {
	const c = p.clothes;
	const t = p.trim ?? shade(c, 0.25);
	switch (p.collar) {
		case 'high':
			return `<path d="M80 136L80 160Q100 168 120 160L120 136Q100 146 80 136Z" fill="${shade(c, -0.15)}"/><path d="M80 158Q100 166 120 158" stroke="${t}" stroke-width="3" fill="none"/><circle cx="100" cy="178" r="3" fill="${t}"/><circle cx="100" cy="192" r="3" fill="${t}"/>`;
		case 'v':
			return `<path d="M86 146L100 176L114 146Z" fill="${skin}"/><path d="M78 150L100 182L122 150" stroke="${t}" stroke-width="4" fill="none" stroke-linejoin="round"/>`;
		case 'robe':
			return `<path d="M84 146L118 200M116 146L96 186" stroke="${t}" stroke-width="5" fill="none"/><path d="M84 146Q100 156 116 146" stroke="${shade(c, -0.25)}" stroke-width="3" fill="none"/>`;
		case 'armor':
			return `<ellipse cx="48" cy="170" rx="30" ry="18" fill="${t}"/><ellipse cx="152" cy="170" rx="30" ry="18" fill="${t}"/><path d="M30 168Q48 154 66 168M134 168Q152 154 170 168" stroke="${shade(t, -0.3)}" stroke-width="2" fill="none"/><path d="M82 142L82 156Q100 164 118 156L118 142Z" fill="${shade(t, -0.15)}"/>`;
		case 'coat':
			return `<path d="M86 146L100 168L114 146Z" fill="#f2ede4"/><path d="M76 148L96 186L92 160L100 168M124 148L104 186L108 160L100 168" fill="${shade(c, -0.18)}" stroke="${t}" stroke-width="1.5"/><circle cx="100" cy="186" r="2.6" fill="${t}"/>`;
	}
}

function brows(p: PortraitArt): string {
	const b = shade(p.hair === '#e9e4dc' ? '#9a9286' : p.hair, -0.15);
	switch (p.brow ?? 'flat') {
		case 'arched':
			return `<path d="M78 82Q86 76 94 81M106 81Q114 76 122 82" stroke="${b}" stroke-width="2.6" fill="none" stroke-linecap="round"/>`;
		case 'heavy':
			return `<path d="M77 83L94 80M106 80L123 83" stroke="${b}" stroke-width="5" fill="none" stroke-linecap="round"/>`;
		default:
			return `<path d="M78 82L94 81M106 81L122 82" stroke="${b}" stroke-width="3" fill="none" stroke-linecap="round"/>`;
	}
}

function eyes(p: PortraitArt): string {
	let s = '';
	for (const x of [86, 114]) {
		s += `<ellipse cx="${x}" cy="92" rx="6.4" ry="3.9" fill="#fbf7ef"/>`;
		s += `<circle cx="${x}" cy="92" r="3.1" fill="${p.eyes}"/><circle cx="${x}" cy="92" r="1.4" fill="#16110d"/><circle cx="${x + 1}" cy="91" r=".8" fill="#fff"/>`;
		s += `<path d="M${x - 7} 91Q${x} 86 ${x + 7} 91" stroke="#2a1d17" stroke-width="1.6" fill="none" stroke-linecap="round"/>`;
	}
	return s;
}

function mouth(p: PortraitArt, skin: string): string {
	const lip = shade(skin, -0.38);
	switch (p.mouth ?? 'neutral') {
		case 'smile':
			return `<path d="M89 116Q100 125 111 116" stroke="${lip}" stroke-width="2.6" fill="none" stroke-linecap="round"/>`;
		case 'smirk':
			return `<path d="M91 118Q102 120 111 113" stroke="${lip}" stroke-width="2.6" fill="none" stroke-linecap="round"/>`;
		case 'stern':
			return `<path d="M90 119L110 119" stroke="${lip}" stroke-width="2.8" stroke-linecap="round"/>`;
		default:
			return `<path d="M91 118Q100 121 109 118" stroke="${lip}" stroke-width="2.6" fill="none" stroke-linecap="round"/>`;
	}
}

function facialHair(p: PortraitArt): string {
	const h = p.hair;
	let s = '';
	if (p.beard === 'full')
		s += `<path d="M67 98C68 132 84 148 100 148C116 148 132 132 133 98C128 112 120 126 100 126C80 126 72 112 67 98Z" fill="${h}"/>`;
	if (p.beard === 'goatee') s += `<path d="M92 124Q100 140 108 124Q100 128 92 124Z" fill="${h}"/>`;
	if (p.beard === 'stubble')
		s += `<path d="M70 104C72 128 86 140 100 140C114 140 128 128 130 104C124 120 114 128 100 128C86 128 76 120 70 104Z" fill="${h}" opacity=".28"/>`;
	if (p.mustache === 'handlebar')
		s += `<path d="M100 111C92 108 84 110 80 116C76 120 72 118 72 114C74 122 84 122 90 116C94 113 98 113 100 114C102 113 106 113 110 116C116 122 126 122 128 114C128 118 124 120 120 116C116 110 108 108 100 111Z" fill="${h}"/>`;
	if (p.mustache === 'thin') s += `<path d="M88 113Q100 109 112 113" stroke="${h}" stroke-width="3" fill="none" stroke-linecap="round"/>`;
	return s;
}

function glasses(p: PortraitArt): string {
	switch (p.glasses) {
		case 'round':
			return `<g stroke="#2b2520" stroke-width="2" fill="#fff" fill-opacity=".12"><circle cx="86" cy="92" r="9"/><circle cx="114" cy="92" r="9"/></g><path d="M95 91Q100 88 105 91M77 90L67 88M123 90L133 88" stroke="#2b2520" stroke-width="2" fill="none"/>`;
		case 'monocle':
			return `<circle cx="114" cy="92" r="9.5" fill="#fff" fill-opacity=".15" stroke="#b08a3c" stroke-width="2.4"/><path d="M123 96Q132 120 126 150" stroke="#b08a3c" stroke-width="1.4" fill="none" stroke-dasharray="2 2"/>`;
		case 'goggles':
			return `<path d="M64 66Q100 56 136 66" stroke="#3a2c22" stroke-width="7" fill="none"/><circle cx="85" cy="64" r="10" fill="#6f8c8f" stroke="#a5792f" stroke-width="3.5"/><circle cx="115" cy="64" r="10" fill="#6f8c8f" stroke="#a5792f" stroke-width="3.5"/><circle cx="82" cy="61" r="3" fill="#fff" opacity=".5"/><circle cx="112" cy="61" r="3" fill="#fff" opacity=".5"/>`;
		default:
			return '';
	}
}

function hat(p: PortraitArt, back: boolean): string {
	const c = p.hatColor ?? '#3b3a46';
	const d = shade(c, -0.25);
	switch (p.hat) {
		case 'hood':
			return back
				? `<path d="M52 158C40 92 58 30 100 28C142 30 160 92 148 158Z" fill="${c}"/>`
				: `<path d="M60 130C52 90 66 46 100 44C134 46 148 90 140 130C138 92 124 58 100 58C76 58 62 92 60 130Z" fill="${d}"/><path d="M58 128C50 86 66 40 100 38C134 40 150 86 142 128" stroke="${shade(c, 0.2)}" stroke-width="2" fill="none"/>`;
		case 'tricorn':
			return back
				? ''
				: `<path d="M70 58C72 34 128 34 130 58Z" fill="${c}"/><path d="M48 66C66 50 82 46 100 54C118 46 134 50 152 66C134 60 118 64 100 70C82 64 66 60 48 66Z" fill="${d}"/><path d="M50 65C66 52 82 48 100 56C118 48 134 52 150 65" stroke="#c9a24a" stroke-width="2" fill="none"/>`;
		case 'cap':
			return back
				? ''
				: `<path d="M64 70C62 44 84 34 104 36C126 38 140 50 138 70Z" fill="${c}"/><path d="M62 70Q100 60 140 70Q100 76 62 70Z" fill="${d}"/><path d="M60 70Q74 82 104 74" stroke="${d}" stroke-width="5" fill="none" stroke-linecap="round"/><circle cx="101" cy="38" r="3" fill="${d}"/>`;
		case 'beret':
			return back
				? ''
				: `<ellipse cx="108" cy="52" rx="44" ry="15" transform="rotate(-10 108 52)" fill="${c}"/><path d="M70 64Q100 56 132 62" stroke="${d}" stroke-width="5" fill="none" stroke-linecap="round"/><path d="M118 36L122 28" stroke="${d}" stroke-width="3" stroke-linecap="round"/>`;
		case 'scarf':
			return back
				? `<path d="M64 96C58 54 80 38 100 38C122 38 144 54 136 96L140 128L60 128Z" fill="${c}"/>`
				: `<path d="M64 88C62 56 82 42 100 42C120 42 138 56 136 88C126 70 116 64 100 64C84 64 74 70 64 88Z" fill="${c}"/><path d="M68 72Q100 58 132 72" stroke="${d}" stroke-width="2" fill="none" stroke-dasharray="3 4"/><path d="M134 96L150 112L140 118L132 104Z" fill="${d}"/>`;
		case 'circlet':
			return back
				? ''
				: `<path d="M67 72Q100 62 133 72" stroke="#c9a24a" stroke-width="3" fill="none"/><path d="M100 60L105 67L100 74L95 67Z" fill="${c}" stroke="#c9a24a" stroke-width="1.5"/>`;
		default:
			return '';
	}
}

function marks(p: PortraitArt, skin: string): string {
	switch (p.mark) {
		case 'scar':
			return `<path d="M118 76L110 108" stroke="${shade(skin, -0.3)}" stroke-width="2" stroke-linecap="round"/><path d="M112 84L117 86M110 92L115 94M109 100L113 102" stroke="${shade(skin, -0.3)}" stroke-width="1.2"/>`;
		case 'freckles': {
			let s = '';
			const pts = [[78, 103], [83, 106], [88, 103], [81, 100], [112, 103], [117, 106], [122, 103], [119, 100], [97, 101], [103, 101]];
			for (const [x, y] of pts) s += `<circle cx="${x}" cy="${y}" r="1.1" fill="${shade(skin, -0.35)}"/>`;
			return s;
		}
		case 'tattoo':
			return `<path d="M72 98L76 106L72 114M78 100L80 106L78 112" stroke="#2f4f6a" stroke-width="1.8" fill="none" stroke-linecap="round"/>`;
		case 'lines':
			return `<path d="M78 99Q86 103 92 99M108 99Q114 103 122 99M84 112Q80 118 82 124M116 112Q120 118 118 124M84 72Q100 68 116 72" stroke="${shade(skin, -0.25)}" stroke-width="1.3" fill="none" stroke-linecap="round"/>`;
		default:
			return '';
	}
}

export function portraitSvg(p: PortraitArt, label: string): string {
	const id = uid('p', p);
	const skin = p.skin;
	const shadow = shade(skin, -0.18);
	const parts = [
		`<defs><linearGradient id="${id}g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${p.bg[0]}"/><stop offset="1" stop-color="${p.bg[1]}"/></linearGradient></defs>`,
		`<rect width="200" height="200" fill="url(#${id}g)"/>`,
		`<circle cx="100" cy="86" r="78" fill="#fff" opacity=".07"/>`,
		hat(p, true),
		hairBack(p),
		// shoulders
		`<path d="M16 200C20 160 58 142 100 142C142 142 180 160 184 200Z" fill="${p.clothes}"/>`,
		// neck
		`<path d="M86 118L86 146Q100 156 114 146L114 118Z" fill="${shadow}"/>`,
		collar(p, skin),
		// ears
		`<ellipse cx="67" cy="96" rx="6" ry="10" fill="${shadow}"/><ellipse cx="133" cy="96" rx="6" ry="10" fill="${shadow}"/>`,
		p.earring ? `<circle cx="133" cy="109" r="3" fill="#d9b44a"/>` : '',
		// head
		`<ellipse cx="${HEAD.cx}" cy="${HEAD.cy}" rx="${HEAD.rx}" ry="${HEAD.ry}" fill="${skin}"/>`,
		`<path d="M70 110Q100 140 130 110Q124 132 100 134Q76 132 70 110Z" fill="${shadow}" opacity=".35"/>`,
		`<circle cx="80" cy="106" r="7" fill="#e0675a" opacity=".12"/><circle cx="120" cy="106" r="7" fill="#e0675a" opacity=".12"/>`,
		marks(p, skin),
		eyes(p),
		brows(p),
		`<path d="M100 95Q96 106 99 109Q102 110 105 107" stroke="${shade(skin, -0.3)}" stroke-width="2" fill="none" stroke-linecap="round"/>`,
		facialHair(p),
		mouth(p, skin),
		hairFront(p),
		glasses(p),
		hat(p, false)
	];
	return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200" role="img" aria-label="${label}"><title>${label}</title>${parts.join('')}</svg>`;
}
