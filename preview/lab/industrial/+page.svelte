<!-- Hosts the editable industrial grammar scene and releases it on navigation. -->
<script lang="ts">
	import { mountPlaygroundShell } from '../../playground-shell.ts';
	import * as district from './industrial-district.ts';
	import script from './industrial-script.txt?playground';

	const title = 'Industrial · City Core';
	const options = {
		title,
		script,
		filename: 'industrial.ts',
		extraModules: { 'industrial-district': district }
	};
</script>

<svelte:head>
	<title>{title}</title>
</svelte:head>

<div {@attach (host) => mountPlaygroundShell(host, options)}></div>
