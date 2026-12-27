<!-- Hosts the editable historic grammar scene and releases it on navigation. -->
<script lang="ts">
	import { mountPlaygroundShell } from '../../playground-shell.ts';
	import * as district from './historic-district.ts';
	import script from './historic-script.txt?playground';

	const title = 'Historic · City Core';
	const options = {
		title,
		script,
		filename: 'historic.ts',
		extraModules: { 'historic-district': district }
	};
</script>

<svelte:head>
	<title>{title}</title>
</svelte:head>

<div {@attach (host) => mountPlaygroundShell(host, options)}></div>
