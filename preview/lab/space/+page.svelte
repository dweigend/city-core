<!-- Hosts the editable Space lab and tears down its playground on navigation. -->
<script lang="ts">
	import { mountPlaygroundShell } from '../../playground-shell.ts';
	import script from './space-lab-script.txt?raw';
	import { createSpaceLab, rect } from './space-lab-viewer.ts';

	const title = 'Space · City Core';

	/** Binds the lab camera and panels to this shell instance. */
	function mount(host: HTMLElement): () => void {
		return mountPlaygroundShell(host, {
			title,
			script,
			filename: 'space.ts',
			extraModules: { 'space-lab-viewer': { createSpaceLab, rect } }
		});
	}
</script>

<svelte:head>
	<title>{title}</title>
</svelte:head>

<div {@attach mount}></div>
