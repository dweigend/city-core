<!-- Mounts the main playground with the editable CityScene starter. -->

<script lang="ts">
	import { onMount } from 'svelte';
	import script from './default-scene-script.txt?playground';
	import { mountPlaygroundShell } from './playground-shell.ts';

	const title = 'city-core playground';
	let host: HTMLDivElement;

	onMount(() => mountPlaygroundShell(host, { script, title }));
</script>

<svelte:head>
	<title>{title}</title>
</svelte:head>

<div bind:this={host}></div>
