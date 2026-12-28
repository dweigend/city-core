<!-- Mount the editable Eco scene and release the shell on navigation. -->
<script lang="ts">
	import { mountPlaygroundShell } from '../../playground-shell.ts';
	import script from './eco-script.txt?playground';
	import * as studies from './eco-studies.ts';

	const title = 'Eco Architecture · City Core';

	/** Attach to the route host and return the shared playground cleanup. */
	function start(host: HTMLElement): () => void {
		return mountPlaygroundShell(host, {
			title,
			script,
			filename: 'eco.ts',
			extraModules: { 'eco-studies': studies }
		});
	}
</script>

<svelte:head>
	<title>{title}</title>
</svelte:head>

<div {@attach start}></div>
