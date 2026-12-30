<script lang="ts">
	// What Ledger Markdown can do, in one table. Shown under the editor on request.
	const rows: [string, string][] = [
		['## Heading   ### Smaller   #### Smallest', 'Headings (the page title is the only top-level one)'],
		['**bold**   *italic*   ++underline++   ~~strike~~', 'Text styles; they can be combined: **bold *and italic***'],
		['==highlight==   x^2^   H~2~O   `code`', 'Highlight, superscript, subscript, inline code'],
		['[text](https://example.com)', 'Link to a web page'],
		['(( then a name', 'Link an entry: pick it from the list (↑ ↓, Enter, Esc closes)'],
		['((The Red Olive Grove))   ((The Red Olive Grove|the grove))', 'Link by name, with your own words after |; saved as a link to that entry, so renaming it never breaks the link'],
		['((red_olive_grove|The Red Olive Grove))', 'Link by unique identifier, when two entries share a name'],
		['!((The Red Olive Grove))   on its own line', 'Embed another entry as a card with its summary'],
		['[TOC]   on its own line', 'Table of contents from the headings'],
		['- item   1. item   - [ ] task   - [x] done', 'Lists; indent two spaces to nest one inside another'],
		['> Quotation   then   > — Who said it', 'Quotation with attribution'],
		['| A | B |   then   | --- | --- |', 'Table; the --- row makes the row above it a header'],
		[':::callout lore Title  …  :::', 'Callout box (aside): note, lore, warning, danger, success'],
		[':::spoiler Label  …  :::', 'Hidden until the reader clicks'],
		[':::details Summary  …  :::', 'Collapsible section; add {open} after the summary to start it open'],
		[':::infobox Title  …  :::', 'Box of facts or links beside the text; the Infobox button has a form for it. Add {left} or {full}, {foldable} or {folded} after the title'],
		['| Label | Value |   ## Section   #### Shaded line   inside an infobox', 'Its rows and headings; <br> starts a new line in a value; :::details makes a section that folds'],
		[':::secret  …  :::', 'GM secret: shown only to GMs, never sent to players'],
		[':::columns  …  +++  …  :::', 'Side-by-side columns (up to four)'],
		['```   …   ```', 'Code block'],
		['Text[^1]   and anywhere:   [^1]: The note', 'Footnote, listed at the end of the text'],
		['{center} Paragraph   ## {right} Heading', 'Alignment: {left} {center} {right} {justify}'],
		['---', 'Divider'],
		['Picture button, or paste or drop an image', 'A picture in the text: ![Alt](file "Caption"){right}. {right} or {left} frames it beside the text that follows; {wide} fills the width; without either it is centred. With the cursor on that line, the Picture button edits it'],
		['Video or Audio button, or drop a file', 'A player in the text: ![Title](file "Caption"), with the same {wide}, {right} and {left} as pictures'],
		['End a line with \\', 'Line break without a new paragraph'],
		['\\*', 'A literal character that would otherwise format text']
	];
</script>

<div class="guide">
	<table>
		<caption>Formatting guide</caption>
		<thead><tr><th scope="col">Type</th><th scope="col">To get</th></tr></thead>
		<tbody>
			{#each rows as [code, what]}
				<tr><td><code>{code}</code></td><td>{what}</td></tr>
			{/each}
		</tbody>
	</table>
	<p class="keys">Keys: Ctrl+B bold · Ctrl+I italic · Ctrl+U underline · Ctrl+K link · Ctrl+Shift+X strike · Ctrl+S save · Enter continues a list · Tab / Shift+Tab nest a list item (⌘ on a Mac)</p>
</div>

<style>
	.guide {
		padding: 0.5rem 0.75rem 0.75rem;
		border-top: var(--border-w, 1px) solid var(--rule);
		font: 0.8125rem/1.45 var(--font-ui);
		overflow-x: auto;
	}
	table {
		border-collapse: collapse;
		width: 100%;
	}
	caption {
		text-align: left;
		font-weight: 700;
		padding-bottom: 0.3rem;
	}
	th {
		text-align: left;
		color: var(--ink-3);
		font-weight: 600;
		padding: 0.2rem 0.5rem 0.2rem 0;
	}
	td {
		padding: 0.3rem 0.75rem 0.3rem 0;
		border-top: 1px solid var(--rule);
		vertical-align: top;
	}
	td:first-child {
		width: 48%;
	}
	code {
		font-size: 0.78rem;
		white-space: pre-wrap;
		overflow-wrap: anywhere;
		background: var(--surface-2);
		padding: 0.05em 0.3em;
		border-radius: 4px;
	}
	.keys {
		margin-top: 0.5rem;
		color: var(--ink-3);
	}
</style>
