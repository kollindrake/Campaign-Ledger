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
		palette: 'M12 3.5a8.5 8.5 0 1 0 0 17c1.2 0 1.8-.8 1.8-1.7 0-1.3-1.2-1.6-1.2-2.8 0-1 .8-1.6 1.8-1.6h2.1a3 3 0 0 0 3-3c0-4.3-3.4-7.9-7.5-7.9zM7.5 11.5h.01M10 7.5h.01M14.5 7.5h.01',
		link: 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1',
		refresh: 'M19.5 12a7.5 7.5 0 1 1-2.2-5.3M19.5 4v4h-4',
		bag: 'M5 8h14l-1 12H6zM9 8V6.5a3 3 0 0 1 6 0V8',
		alert: 'M12 4l9 16H3zM12 10v4M12 17h.01',
		check: 'M5 12.5l4.5 4.5L19 7.5',
		web: 'M6 7a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM18 9a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM9 21a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM18 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM7.9 5.6l8.2 1.2M6.6 6.9l1.9 10.2M17.6 9l.3 6M10.9 18.6l5.2-.4',
		plus: 'M12 5v14M5 12h14',
		download: 'M12 4v11M7.5 10.5L12 15l4.5-4.5M5 19.5h14',
		fit: 'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5',
		image: 'M4.5 5.5h15v13h-15zM4.5 15.5l4.5-4.5 4 4 2.5-2.5 4 4M15.5 9.5h.01',
		file: 'M6 3.5h8l4 4v13H6zM14 3.5v4h4M9 13h6M9 16.5h6',
		trash: 'M5 7h14M10 7V4.5h4V7M7 7l1 13h8l1-13M10.5 10.5v6M13.5 10.5v6',
		edit: 'M4.5 19.5l1-4.5L16 4.5l3.5 3.5L9 18.5zM14 6.5l3.5 3.5',
		list: 'M9 6.5h11M9 12h11M9 17.5h11M4.5 6.5h.01M4.5 12h.01M4.5 17.5h.01'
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
