<!-- Mount the editable Flora scenes and release the shell on navigation. -->
<script lang="ts">
	import { mountPlaygroundShell } from '../../playground-shell.ts';
	import * as scenes from './flora-scenes.ts';
	import script from './flora-script.txt?playground';

	const title = 'Urban Flora · City Core';

	/** Attach the shared viewport and return its cleanup. */
	function start(host: HTMLElement): () => void {
		return mountPlaygroundShell(host, {
			title,
			script,
			filename: 'flora.ts',
			extraModules: { 'flora-scenes': scenes }
		});
	}
</script>

<svelte:head>
	<title>{title}</title>
</svelte:head>

<div {@attach start}></div>
