<script lang="ts" module>
	import type { PropertyType } from '#lib/types';
	export interface EditableConfig {
		name: string;
		type: PropertyType;
		description: string;
		visibility: 'members' | 'gm';
		pinned: boolean;
		icon: string;
		min: string;
		max: string;
		defaultValue: string;
		formula: string;
		options: string;
		random: string;
		value: string;
	}
	export function blankConfig(type: PropertyType = 'text'): EditableConfig {
		return { name: '', type, description: '', visibility: 'members', pinned: false, icon: '', min: '', max: '', defaultValue: '', formula: '', options: '', random: '', value: '' };
	}
</script>

<script lang="ts">
	import { MARKER_ICONS } from '#lib/nav';
	import { PROPERTY_TYPES } from '#lib/properties';
	import MentionInput from '../MentionInput.svelte';
	import type { PickEntry } from './types';

	// The settings of one property. Only the fields that matter for the chosen
	// type are shown. `named` gives inputs form names (entry page); the kit
	// editor binds them and sends the whole list as JSON instead.
	let { cfg = $bindable(), named = true, showValue = true, entries = [], idPrefix }: { cfg: EditableConfig; named?: boolean; showValue?: boolean; entries?: PickEntry[]; idPrefix: string } = $props();
	const has = (f: string) => (PROPERTY_TYPES[cfg.type].fields as string[]).includes(f);
	const n = (k: string) => (named ? k : undefined);
	const id = (k: string) => `${idPrefix}-${k}`;
</script>

<div class="row">
	<div class="field">
		<label for={id('name')}>Name</label>
		<input id={id('name')} name={n('name')} bind:value={cfg.name} maxlength="60" required autocomplete="off" />
	</div>
	<div class="field">
		<label for={id('type')}>Type</label>
		<select id={id('type')} name={n('type')} bind:value={cfg.type}>
			{#each Object.entries(PROPERTY_TYPES) as [k, t]}<option value={k}>{t.glyph} {t.label}</option>{/each}
		</select>
	</div>
</div>

{#if showValue && has('value') && cfg.type !== 'random'}
	<div class="field">
		<label for={id('value')}>Value</label>
		{#if cfg.type === 'checkbox'}
			<label class="check"><input id={id('value')} type="checkbox" name={n('value')} checked={cfg.value === 'true'} onchange={(e) => (cfg.value = e.currentTarget.checked ? 'true' : '')} value="on" /> Ticked</label>
		{:else if cfg.type === 'dropdown'}
			<select id={id('value')} name={n('value')} bind:value={cfg.value}>
				<option value="">—</option>
				{#each cfg.options.split(/[\n,]/).map((o) => o.trim()).filter(Boolean) as o}<option value={o}>{o}</option>{/each}
			</select>
		{:else if cfg.type === 'entry'}
			<select id={id('value')} name={n('value')} bind:value={cfg.value}>
				<option value="">None</option>
				{#each entries as e (e.id)}<option value={e.id}>{e.name}{e.gmOnly ? ' (GM only)' : ''}</option>{/each}
			</select>
		{:else if cfg.type === 'paragraph'}
			<MentionInput id={id('value')} name={named ? 'value' : `${idPrefix}-value`} bind:value={cfg.value} {entries} rows={4} />
			<span class="hint">Type @ to mention an entry.</span>
		{:else}
			<input id={id('value')} name={n('value')} type={cfg.type === 'number' ? 'number' : 'text'} step="any" bind:value={cfg.value} />
		{/if}
	</div>
{/if}

{#if has('formula')}
	<div class="field">
		<label for={id('formula')}>Formula</label>
		<input id={id('formula')} name={n('formula')} bind:value={cfg.formula} placeholder={'ceil(({Constitution} * {Level}) / 2)'} autocomplete="off" />
		<span class="hint">{'Use {Property name}, {name} for the entry name, + − × ÷, parentheses, floor, ceil, round, min, max.'}</span>
	</div>
{/if}

{#if has('min') || has('max')}
	<div class="row">
		<div class="field">
			<label for={id('min')}>Minimum <span class="hint">number or {'{Property}'}</span></label>
			<input id={id('min')} name={n('min')} bind:value={cfg.min} autocomplete="off" />
		</div>
		<div class="field">
			<label for={id('max')}>Maximum <span class="hint">e.g. 20 or {'{MaxHP}'}</span></label>
			<input id={id('max')} name={n('max')} bind:value={cfg.max} autocomplete="off" />
		</div>
	</div>
{/if}

{#if has('options')}
	<div class="field">
		<label for={id('options')}>Options <span class="hint">one per line or comma separated</span></label>
		<textarea id={id('options')} name={n('options')} rows="3" bind:value={cfg.options}></textarea>
	</div>
{/if}

{#if has('random')}
	<div class="field">
		<label for={id('random')}>Random value <span class="hint">a range like 1-100, or choices like Common, Uncommon, Rare</span></label>
		<input id={id('random')} name={n('random')} bind:value={cfg.random} autocomplete="off" />
		<span class="hint">Rolled once when the property is added or a kit is applied, then kept.</span>
	</div>
{/if}

{#if has('defaultValue') && !showValue}
	<div class="field">
		<label for={id('default')}>Default value</label>
		{#if cfg.type === 'checkbox'}
			<label class="check"><input id={id('default')} type="checkbox" checked={cfg.defaultValue === 'true'} onchange={(e) => (cfg.defaultValue = e.currentTarget.checked ? 'true' : '')} /> Ticked</label>
		{:else if cfg.type === 'dropdown'}
			<select id={id('default')} bind:value={cfg.defaultValue}>
				<option value="">—</option>
				{#each cfg.options.split(/[\n,]/).map((o) => o.trim()).filter(Boolean) as o}<option value={o}>{o}</option>{/each}
			</select>
		{:else}
			<input id={id('default')} type={cfg.type === 'number' ? 'number' : 'text'} step="any" bind:value={cfg.defaultValue} />
		{/if}
	</div>
{/if}

<div class="field">
	<label for={id('desc')}>Description <span class="hint">optional, shown as help</span></label>
	<input id={id('desc')} name={n('description')} bind:value={cfg.description} maxlength="300" />
</div>

<div class="row">
	<div class="field">
		<label for={id('vis')}>Who can see it</label>
		<select id={id('vis')} name={n('visibility')} bind:value={cfg.visibility}>
			<option value="members">Everyone who can see the entry</option>
			<option value="gm">GM only</option>
		</select>
	</div>
	{#if cfg.type !== 'section'}
		<div class="field">
			<label for={id('icon')}>Icon</label>
			<select id={id('icon')} name={n('icon')} bind:value={cfg.icon}>
				<option value="">None</option>
				{#each MARKER_ICONS as i}<option value={i}>{i}</option>{/each}
			</select>
		</div>
		<label class="check"><input type="checkbox" name={n('pinned')} bind:checked={cfg.pinned} /> Pin to the entry's sidebar</label>
	{/if}
</div>
