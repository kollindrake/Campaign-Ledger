<script lang="ts">
	import { tokenizeCss } from '#lib/css-highlight';

	// A textarea with syntax highlighting drawn underneath it. The text is
	// transparent in the textarea and coloured in the layer below, so
	// selection, undo and screen readers all work as in a normal textarea.
	let { value = $bindable(''), id, placeholder = '', rows = 14 }: { value: string; id: string; placeholder?: string; rows?: number } = $props();
	const tokens = $derived(tokenizeCss(value));
	let layer = $state<HTMLPreElement>();
	function sync(e: Event) {
		const t = e.currentTarget as HTMLTextAreaElement;
		if (layer) {
			layer.scrollTop = t.scrollTop;
			layer.scrollLeft = t.scrollLeft;
		}
	}
	function onKeydown(e: KeyboardEvent) {
		// Tab inserts a tab; Escape then Tab leaves the editor (keyboard users aren't trapped).
		if (e.key === 'Tab' && !e.shiftKey && !escaped) {
			const t = e.currentTarget as HTMLTextAreaElement;
			e.preventDefault();
			const [a, b] = [t.selectionStart, t.selectionEnd];
			value = value.slice(0, a) + '\t' + value.slice(b);
			queueMicrotask(() => (t.selectionStart = t.selectionEnd = a + 1));
		}
		escaped = e.key === 'Escape';
	}
	let escaped = false;
</script>

<div class="css-editor" style="--rows:{rows}">
	<pre class="layer" bind:this={layer} aria-hidden="true"><code
			>{#each tokens as t, i (i)}<span class="tk-{t.kind}">{t.text}</span>{/each}{'\n'}</code
		></pre>
	<textarea {id} bind:value spellcheck="false" autocapitalize="off" {placeholder} onscroll={sync} oninput={sync} onkeydown={onKeydown} aria-describedby="{id}-kbd"></textarea>
	<p class="visually-hidden" id="{id}-kbd">Tab inserts a tab. Press Escape, then Tab, to leave the editor.</p>
</div>

<style>
	.css-editor {
		position: relative;
		height: calc(var(--rows) * 1.55em + 1.2rem);
		font-family: ui-monospace, 'Cascadia Code', Menlo, Consolas, monospace;
		font-size: 0.8125rem;
		line-height: 1.55;
		tab-size: 2;
		border: 1px solid var(--rule-strong);
		border-radius: var(--radius-sm);
		background: var(--code-bg, #1b1d22);
		overflow: hidden;
	}
	.layer,
	textarea {
		position: absolute;
		inset: 0;
		margin: 0;
		padding: 0.6rem 0.75rem;
		font: inherit;
		line-height: inherit;
		white-space: pre-wrap;
		overflow-wrap: anywhere;
		overflow: auto;
		border: 0;
	}
	.layer {
		color: #d8dee9;
		pointer-events: none;
	}
	textarea {
		resize: none;
		background: transparent;
		color: transparent;
		caret-color: #fff;
	}
	textarea::placeholder {
		color: #7d8590;
	}
	textarea::selection {
		background: color-mix(in srgb, var(--accent) 35%, transparent);
		color: transparent;
	}
	textarea:focus-visible {
		outline: 2px solid var(--focus);
		outline-offset: -3px;
	}
	.tk-comment {
		color: #7f8c98;
		font-style: italic;
	}
	.tk-string {
		color: #a5d6a7;
	}
	.tk-at {
		color: #c792ea;
	}
	.tk-selector {
		color: #ffcb6b;
	}
	.tk-property {
		color: #82aaff;
	}
	.tk-value {
		color: #eeffff;
	}
	.tk-number {
		color: #f78c6c;
	}
	.tk-punct {
		color: #89ddff;
	}
</style>
