<!-- Mounts the editable Grid lab and releases the shared shell on navigation. -->

<script lang="ts">
	import { mountPlaygroundShell } from '../../playground-shell.ts';
	import script from './grid-lab-script.txt?playground';
	import { createGridViewer } from './grid-lab-viewer.ts';

	const title = 'Adaptive Grid · City Core';
	const extraModules = { 'grid-lab-viewer': { createGridViewer } };

	function mount(host: HTMLElement): () => void {
		return mountPlaygroundShell(host, { title, script, filename: 'grid.ts', extraModules });
	}
</script>

<svelte:head>
	<title>{title}</title>
</svelte:head>

<div {@attach mount}></div>
