<script lang="ts">
	import type { IconName } from '#lib/nav';

	let { name, size = 20, label }: { name: IconName | string; size?: number; label?: string } = $props();

	const paths: Record<string, string> = {
		home: 'M4 11l8-7 8 7M6 9.5V20h4.5v-5h3v5H18V9.5',
		bookmark: 'M7 4h10v16l-5-3.5L7 20z',
		'bookmark-fill': 'M7 4h10v16l-5-3.5L7 20z',
		search: 'M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13zM15.5 15.5L20 20',
		user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.5 20c1-3.6 4-5.5 7.5-5.5s6.5 1.9 7.5 5.5',
		pin: 'M12 21s-6-5.6-6-11a6 6 0 1 1 12 0c0 5.4-6 11-6 11zM12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
		flag: 'M5 21V4M5 4h11l-2 4 2 4H5',
		scroll: 'M7 4h11v13a3 3 0 0 1-3 3H6a2 2 0 0 1-2-2v-2h11v2a2 2 0 0 0 2 2M7 4a2 2 0 0 0-2 2v10M10 8h5M10 11.5h5',
		calendar: 'M4.5 6.5h15v13h-15zM4.5 10.5h15M8.5 4v4M15.5 4v4',
		clock: 'M12 20.5a8.5 8.5 0 1 0 0-17 8.5 8.5 0 0 0 0 17zM12 7.5V12l3 2',
		book: 'M12 6.5C10 5 7 4.5 4 5v13.5c3-.5 6 0 8 1.5 2-1.5 5-2 8-1.5V5c-3-.5-6 0-8 1.5zM12 6.5V20',
		settings: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19 12l1.8-1-1.5-3.2-2 .3-1.4-1.4.3-2L13 3.2 12 5h-.1l-1-1.8-3.2 1.5.3 2-1.4 1.4-2-.3L3.2 11 5 12l-1.8 1 1.5 3.2 2-.3 1.4 1.4-.3 2 3.2 1.5 1-1.8 1 1.8 3.2-1.5-.3-2 1.4-1.4 2 .3 1.5-3.2z',
		chevron: 'M9 6l6 6-6 6',
		menu: 'M4 7h16M4 12h16M4 17h16',
		close: 'M6 6l12 12M18 6L6 18',
		sidebar: 'M4 5h16v14H4zM9.5 5v14M14.5 10l-2 2 2 2',
		globe: 'M12 20.5a8.5 8.5 0 1 0 0-17 8.5 8.5 0 0 0 0 17zM3.5 12h17M12 3.5c2.5 2.6 3.5 5.4 3.5 8.5s-1 5.9-3.5 8.5c-2.5-2.6-3.5-5.4-3.5-8.5s1-5.9 3.5-8.5z',
		hourglass: 'M7 3.5h10M7 20.5h10M8 3.5c0 4 4 5.5 4 8.5s-4 4.5-4 8.5M16 3.5c0 4-4 5.5-4 8.5s4 4.5 4 8.5',
		dice: 'M5 5h14v14H5zM9 9h.01M15 9h.01M12 12h.01M9 15h.01M15 15h.01',
		swap: 'M7 7h11l-3-3M17 17H6l3 3',
		'eye-off': 'M3 3l18 18M10.6 6.2A9.8 9.8 0 0 1 12 6c5 0 8.5 4.5 9 6-.3.9-1.3 2.6-3 4M6.4 7.6C4.6 8.9 3.4 10.7 3 12c.5 1.5 4 6 9 6 1.4 0 2.7-.3 3.8-.9M9.9 9.9a3 3 0 0 0 4.2 4.2',
		external: 'M14 4h6v6M20 4l-9 9M18 14v5H5V6h5',
		map: 'M3.5 6.5l5.5-2 6 2 5.5-2v13l-5.5 2-6-2-5.5 2zM9 4.5v13M15 6.5v13',
		hand: 'M8 13V6.5a1.5 1.5 0 0 1 3 0V12M11 11V5a1.5 1.5 0 0 1 3 0v6M14 11V6.5a1.5 1.5 0 0 1 3 0V14c0 3.5-2.5 6.5-6 6.5-2.5 0-4-1-5.5-3.5L3.8 14a1.5 1.5 0 0 1 2.6-1.5L8 15',
		target: 'M12 19a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM12 2.5V5M12 19v2.5M2.5 12H5M19 12h2.5',
		brush: 'M14.5 4.5l5 5-8 8-5-5zM6.5 12.5c-2 0-3 1.5-3 3.5 0 1.5-.5 3-1.5 3.5 2.5 1 6 .5 7-2',
		line: 'M5 19L19 5M5 19a1.5 1.5 0 1 0 0-.01M19 5a1.5 1.5 0 1 0 0-.01',
		eraser: 'M9 20h11M4.5 15.5l9.5-10 6 6-8.5 8.5H8.5zM9 11l6 6',
		eyedropper: 'M14 6l4 4M16.5 3.5a2.1 2.1 0 0 1 3 3L17 9l-2-2zM15 8l-9 9-2 3 3-2 9-9',
		marquee: 'M4 4h3M10 4h4M17 4h3v3M20 10v4M20 17v3h-3M14 20h-4M7 20H4v-3M4 14v-4M4 7V4',
		bucket: 'M5 11l7-7 7 7-7 7zM5 11h14M20 15s1.5 2 1.5 3a1.5 1.5 0 0 1-3 0c0-1 1.5-3 1.5-3z',
		undo: 'M9 14L4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3',
		redo: 'M15 14l5-5-5-5M20 9H10a6 6 0 0 0 0 12h3',
		grid: 'M7 4.5l-4 7 4 7h7l4-7-4-7zM14 11.5h7',
		hash: 'M9 4L7 20M17 4l-2 16M4.5 9h16M3.5 15h16',
		lock: 'M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3',
		unlock: 'M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 6.8-1.2',
		'pin-off': 'M3 3l18 18M9 5.3A6 6 0 0 1 18 10c0 1.7-.6 3.4-1.5 4.9M14.3 17.6C13.1 19.6 12 21 12 21s-6-5.6-6-11c0-.6.1-1.2.3-1.8',
		plus: 'M12 5v14M5 12h14',
		download: 'M12 4v11M7.5 10.5L12 15l4.5-4.5M5 19.5h14',
		trash: 'M5 7h14M10 7V4.5h4V7M7 7l1 13h8l1-13M10.5 11v5.5M13.5 11v5.5',
		hexagon: 'M7.5 4.5h9L21 12l-4.5 7.5h-9L3 12z',
		castle: 'M4 20V8h3v3h3V8h4v3h3V8h3v12h-6v-4a2 2 0 0 0-4 0v4z',
		border: 'M7.5 4.5h9L21 12l-4.5 7.5h-9L3 12zM3 12l4.5-7.5',
		sliders: 'M5 6h14M5 12h14M5 18h14M9 4v4M15 10v4M8 16v4',
		edit: 'M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4',
		check: 'M5 12.5l4.5 4.5L19 7.5'
	};
</script>

<svg
	width={size}
	height={size}
	viewBox="0 0 24 24"
	fill={name === 'bookmark-fill' ? 'currentColor' : 'none'}
	stroke="currentColor"
	stroke-width="1.8"
	stroke-linecap="round"
	stroke-linejoin="round"
	role={label ? 'img' : undefined}
	aria-label={label}
	aria-hidden={label ? undefined : 'true'}
	focusable="false"
>
	<path d={paths[name] ?? ''} />
</svg>
