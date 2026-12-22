<!-- Hosts the editable spectrum grammar scene and releases it on navigation. -->
<script lang="ts">
	import { mountPlaygroundShell } from '../../playground-shell.ts';
	import script from './spectrum-script.txt?raw';

	const title = 'Spectrum · City Core';

	/** Mounts the shared editor and live viewport with their navigation cleanup. */
	function mount(host: HTMLElement): () => void {
		return mountPlaygroundShell(host, { title, script, filename: 'spectrum.ts' });
	}
</script>

<svelte:head>
	<title>{title}</title>
</svelte:head>

<div {@attach mount}></div>
