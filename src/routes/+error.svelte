<script lang="ts">
	import { page } from '$app/state';
	import DefaultError from '#lib/components/DefaultError.svelte';
</script>

<DefaultError status={page.status} message={page.error?.message} />
