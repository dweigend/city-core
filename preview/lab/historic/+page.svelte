<!-- Hosts the editable historic grammar scene and releases it on navigation. -->
<script lang="ts">
	import { mountPlaygroundShell } from '../../playground-shell.ts';
	import { DISTRICT_PROTOTYPES, districtPlacements } from './historic-district.ts';
	import script from './historic-script.txt?raw';

	const title = 'Historic · City Core';

	/** Mounts the shared editor and live viewport and binds the `city-1000` district layout. */
	function mount(host: HTMLElement): () => void {
		return mountPlaygroundShell(host, {
			title,
			script,
			filename: 'historic.ts',
			extraModules: { 'historic-district': { DISTRICT_PROTOTYPES, districtPlacements } }
		});
	}
</script>

<svelte:head>
	<title>{title}</title>
</svelte:head>

<div {@attach mount}></div>
