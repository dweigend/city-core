<!-- Hosts the editable Envelope verification lab and releases the playground on navigation. -->
<script lang="ts">
	import { mountPlaygroundShell } from '../../playground-shell.ts';
	import script from './envelope-script.txt?raw';

	const title = 'Envelope · City Core';

	/** Mounts the shared split-view editor and WebGPU viewport for the Envelope lab. */
	function mount(host: HTMLElement): () => void {
		return mountPlaygroundShell(host, {
			title,
			script,
			filename: 'envelope.ts'
		});
	}
</script>

<svelte:head>
	<title>{title}</title>
</svelte:head>

<div {@attach mount}></div>
