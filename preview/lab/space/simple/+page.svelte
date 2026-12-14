<!-- Hosts the editable Space introduction and tears down its playground on navigation. -->
<script lang="ts">
	import { mountPlaygroundShell } from '../../../playground-shell.ts';
	import { createSpaceLab, rect } from '../space-lab-viewer.ts';
	import script from '../space-simple-script.txt?raw';

	const title = 'Space · Hello World';

	/** Binds the lab camera and panels to this shell instance. */
	function mount(host: HTMLElement): () => void {
		return mountPlaygroundShell(host, {
			title,
			script,
			filename: 'space-simple.ts',
			extraModules: { 'space-lab-viewer': { createSpaceLab, rect } }
		});
	}
</script>

<svelte:head>
	<title>{title}</title>
</svelte:head>

<div {@attach mount}></div>
