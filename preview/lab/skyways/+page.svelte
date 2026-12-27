<!-- Hosts the editable Skyways Core verification lab and releases the playground on navigation. -->
<script lang="ts">
	import { mountPlaygroundShell } from '../../playground-shell.ts';
	import { cityDistricts } from '../city-flow/city-districts.ts';
	import { sampleRequests } from './skyways-requests.ts';
	import script from './skyways-script.txt?playground';
	import { createSkywaysLab } from './skyways-viewer.ts';

	const title = 'Skyways Core · City Core';

	/** Binds the district preset, request sampler, and Skyways viewer to this editor run. */
	function mount(host: HTMLElement): () => void {
		return mountPlaygroundShell(host, {
			title,
			script,
			filename: 'skyways.ts',
			extraModules: { 'skyways-viewer': { cityDistricts, createSkywaysLab, sampleRequests } }
		});
	}
</script>

<svelte:head>
	<title>{title}</title>
</svelte:head>

<div {@attach mount}></div>
