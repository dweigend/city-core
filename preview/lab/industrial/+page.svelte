<!-- Hosts the editable Industrial Grammar scene and releases it on navigation. -->
<script lang="ts">
	import { mountPlaygroundShell } from '../../playground-shell.ts';
	import { INDUSTRIAL_PROTOTYPES, industrialPlacements, industrialVolumes } from './industrial-district.ts';
	import script from './industrial-script.txt?raw';

	const title = 'Industrial Grammar · City Core';

	/** Mounts the shared editor and live viewport and binds the industrial volumes and district layout. */
	function mount(host: HTMLElement): () => void {
		return mountPlaygroundShell(host, {
			title,
			script,
			filename: 'industrial.ts',
			extraModules: { 'industrial-district': { INDUSTRIAL_PROTOTYPES, industrialPlacements, industrialVolumes } }
		});
	}
</script>

<svelte:head>
	<title>{title}</title>
</svelte:head>

<div {@attach mount}></div>
