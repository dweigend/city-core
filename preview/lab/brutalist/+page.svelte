<!-- Mounts the editable Brutalist studies and releases the shared playground on navigation. -->
<script lang="ts">
	import { mountPlaygroundShell } from '../../playground-shell.ts';
	import * as district from './brutalist-district.ts';
	import script from './brutalist-script.txt?raw';
	import * as stage from './brutalist-stage.ts';

	const title = 'Brutalist · City Core';
	const options = {
		title,
		script,
		filename: 'brutalist.ts',
		extraModules: { 'brutalist-district': district, 'brutalist-stage': stage }
	};
</script>

<svelte:head>
	<title>{title}</title>
</svelte:head>

<div {@attach (host) => mountPlaygroundShell(host, options)}></div>
