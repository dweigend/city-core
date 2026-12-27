<!-- Hosts the editable Skyways Live closed-loop host lab and releases it on navigation. -->
<script lang="ts">
	import { mountPlaygroundShell } from '../../playground-shell.ts';
	import { cityDistricts } from '../city-flow/city-districts.ts';
	import { createSkywaysLiveLab } from './live-viewer.ts';
	import script from './skyways-live-script.txt?playground';

	const title = 'Skyways Live · City Core';

	/** Binds the district preset and coordinate-free live host viewer to this editor run. */
	function mount(host: HTMLElement): () => void {
		return mountPlaygroundShell(host, {
			title,
			script,
			filename: 'skyways-live.ts',
			extraModules: { 'skyways-live-viewer': { cityDistricts, createSkywaysLiveLab } }
		});
	}
</script>

<svelte:head>
	<title>{title}</title>
</svelte:head>

<div {@attach mount}></div>
