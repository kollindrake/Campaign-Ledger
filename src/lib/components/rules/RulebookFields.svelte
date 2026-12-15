<script lang="ts">
	// Title, description, shelf and who can read it: shared by the upload and
	// edit forms of the rules library.
	let {
		prefix,
		title = $bindable(''),
		description = '',
		shelf = '',
		visibility = 'members',
		shelves = []
	}: {
		/** makes the field ids unique on the page */
		prefix: string;
		title?: string;
		description?: string;
		shelf?: string;
		visibility?: 'members' | 'gm';
		shelves?: string[];
	} = $props();
</script>

<div class="field">
	<label for="{prefix}-title">Title</label>
	<input id="{prefix}-title" name="title" bind:value={title} required maxlength="120" autocomplete="off" />
</div>
<div class="field">
	<label for="{prefix}-description">Description <span class="hint">(optional)</span></label>
	<textarea id="{prefix}-description" name="description" maxlength="400" rows="2">{description}</textarea>
</div>
<div class="field">
	<label for="{prefix}-shelf">Shelf <span class="hint">(optional, such as Core rules or Supplements)</span></label>
	<input id="{prefix}-shelf" name="shelf" value={shelf} maxlength="60" list="{prefix}-shelves" autocomplete="off" />
	<datalist id="{prefix}-shelves">{#each shelves as s (s)}<option value={s}></option>{/each}</datalist>
</div>
<fieldset>
	<legend>Who can read it</legend>
	<label class="check"><input type="radio" name="visibility" value="members" checked={visibility === 'members'} /> Players and Game Masters</label>
	<label class="check"><input type="radio" name="visibility" value="gm" checked={visibility === 'gm'} /> Game Masters only</label>
</fieldset>
