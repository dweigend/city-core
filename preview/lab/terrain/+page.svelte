<!-- Hosts the editable terrain lab and tears down its playground on navigation. -->
<script lang="ts">
	import { mountPlaygroundShell } from '../../playground-shell.ts';
	import script from './terrain-lab-script.txt?playground';
	import { mountTerrainViewer } from './terrain-lab-viewer.ts';

	const title = 'Generative Terrain · City Core';

	/** Binds the lab camera and panels to this shell instance. */
	function mount(host: HTMLElement): () => void {
		return mountPlaygroundShell(host, {
			title,
			script,
			filename: 'terrain.ts',
			extraModules: { 'terrain-lab-viewer': { mountTerrainViewer } }
		});
	}
</script>

<svelte:head>
	<title>{title}</title>
</svelte:head>

<div {@attach mount}></div>
