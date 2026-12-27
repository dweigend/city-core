<!-- Hosts the editable recipes grammar scene and releases it on navigation. -->
<script lang="ts">
	import { mountPlaygroundShell } from '../../playground-shell.ts';
	import script from './recipes-script.txt?playground';

	const title = 'Recipes · City Core';
	const options = {
		title,
		script,
		filename: 'recipes.ts'
	};
</script>

<svelte:head>
	<title>{title}</title>
</svelte:head>

<div {@attach (host) => mountPlaygroundShell(host, options)}></div>
