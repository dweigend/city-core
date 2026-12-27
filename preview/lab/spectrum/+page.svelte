<!-- Hosts the editable spectrum grammar scene and releases it on navigation. -->
<script lang="ts">
	import { mountPlaygroundShell } from '../../playground-shell.ts';
	import script from './spectrum-script.txt?playground';

	const title = 'Spectrum · City Core';
	const options = {
		title,
		script,
		filename: 'spectrum.ts'
	};
</script>

<svelte:head>
	<title>{title}</title>
</svelte:head>

<div {@attach (host) => mountPlaygroundShell(host, options)}></div>
