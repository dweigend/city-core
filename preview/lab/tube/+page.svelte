<!-- Mount the editable Tube studies and release the shell on navigation. -->
<script lang="ts">
	import { mountPlaygroundShell } from '../../playground-shell.ts';
	import script from './tube-script.txt?playground';
	import * as studies from './tube-studies.ts';

	const title = 'Tube Architecture · City Core';

	/** Attach the shared viewport and return its cleanup. */
	function start(host: HTMLElement): () => void {
		return mountPlaygroundShell(host, {
			title,
			script,
			filename: 'tube.ts',
			extraModules: { 'tube-studies': studies }
		});
	}
</script>

<svelte:head>
	<title>{title}</title>
</svelte:head>

<div {@attach start}></div>
