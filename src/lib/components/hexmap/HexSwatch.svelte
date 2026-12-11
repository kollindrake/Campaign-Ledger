<script lang="ts">
	import type { ResolvedTile } from '#lib/hexmap/tiles';

	let { tile, size = 56 }: { tile: ResolvedTile; size?: number } = $props();

	// flat-top hex of radius 48 in a 100×100 box centred on 0,0
	const pts = Array.from({ length: 6 }, (_, i) => {
		const a = (Math.PI / 3) * i;
		return `${(48 * Math.cos(a)).toFixed(2)},${(48 * Math.sin(a)).toFixed(2)}`;
	}).join(' ');
	const pid = $props.id();
	const uid = `hx-${pid}`;
	const isIcon = $derived(tile.layer === 'icon');
	const fill = $derived(isIcon ? '#efe8d8' : tile.color);
</script>

<svg width={size} height={size * 0.9} viewBox="-50 -45 100 90" aria-hidden="true" focusable="false">
	<defs><clipPath id={uid}><polygon points={pts} /></clipPath></defs>
	<polygon points={pts} fill={fill} />
	{#if tile.svg}
		<g clip-path={isIcon ? undefined : `url(#${uid})`}>{@html tile.svg}</g>
	{:else if tile.image}
		{#if tile.mode === 'texture'}
			<image href={tile.image} x="-48" y="-42" width="96" height="84" preserveAspectRatio="xMidYMid slice" clip-path="url(#{uid})" />
		{:else}
			<image href={tile.image} x="-30" y="-30" width="60" height="60" preserveAspectRatio="xMidYMid meet" />
		{/if}
	{/if}
	<polygon points={pts} fill="none" stroke="#14100c" stroke-width="3.5" stroke-linejoin="round" />
</svg>
