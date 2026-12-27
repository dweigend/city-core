<!-- Hosts the editable walking network and releases the shared playground on navigation. -->
<script lang="ts">
	import { mountPlaygroundShell } from '../../playground-shell.ts';
	import { cityDistricts } from './city-districts.ts';
	import script from './city-flow-script.txt?playground';
	import { createCityFlowLab } from './city-flow-viewer.ts';

	const title = 'City Flow · City Core';

	/** Binds the district presets and viewport to this editor run. */
	function mount(host: HTMLElement): () => void {
		return mountPlaygroundShell(host, {
			title,
			script,
			filename: 'city-flow.ts',
			extraModules: { 'city-flow-viewer': { cityDistricts, createCityFlowLab } }
		});
	}
</script>

<svelte:head>
	<title>{title}</title>
</svelte:head>

<div {@attach mount}></div>
