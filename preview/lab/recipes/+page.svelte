<!-- Hosts the editable recipes grammar scene and releases it on navigation. -->
<script lang="ts">
	import { mountPlaygroundShell } from '../../playground-shell.ts';
	import script from './recipes-script.txt?raw';

	const title = 'Recipes · City Core';

	/** Mounts the shared split-view editor and WebGPU viewport with their navigation cleanup. */
	function mount(host: HTMLElement): () => void {
		return mountPlaygroundShell(host, {
			title,
			script,
			filename: 'recipes.ts'
		});
	}
</script>

<svelte:head>
	<title>{title}</title>
</svelte:head>

<div {@attach mount}></div>
