<!-- Mount the seven editable SDK cases and release the shell on navigation. -->
<script lang="ts">
	import { mountPlaygroundShell } from '../../playground-shell.ts';
	import * as capture from '../tube/tube-capture.ts';
	import script from './sdk-script.txt?playground';

	const title = 'SDK cases · City Core';
	const options = { title, script, filename: 'sdk.ts', extraModules: { 'gpu-capture': capture } };
</script>

<svelte:head>
	<title>{title}</title>
</svelte:head>

<div {@attach (host) => mountPlaygroundShell(host, options)}></div>
