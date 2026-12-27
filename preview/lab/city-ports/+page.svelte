<!-- Hosts the editable CPU massing & ports verification lab and releases the playground on navigation. -->
<script lang="ts">
	import { mountPlaygroundShell } from '../../playground-shell.ts';
	import { cityDistricts } from '../city-flow/city-districts.ts';
	import script from './city-ports-script.txt?playground';
	import { createCityPortsLab } from './city-ports-viewer.ts';

	const title = 'City Massing & Ports · City Core';

	/** Binds the district preset and massing viewer to this editor run. */
	function mount(host: HTMLElement): () => void {
		return mountPlaygroundShell(host, {
			title,
			script,
			filename: 'city-ports.ts',
			extraModules: { 'city-ports-viewer': { cityDistricts, createCityPortsLab } }
		});
	}
</script>

<svelte:head>
	<title>{title}</title>
</svelte:head>

<div {@attach mount}></div>
