<!-- Keeps the study visible during hydration and releases its playground on navigation. -->
<script lang="ts">
	import { mountPlaygroundShell } from '../../playground-shell.ts';
	import { errorMessage } from '../../script-runner.ts';
	import * as district from './brutalist-district.ts';
	import script from './brutalist-script.txt?playground';
	import * as stage from './brutalist-stage.ts';
	import * as volumes from './brutalist-volumes.ts';

	const title = 'Brutalist · City Core';
	let status = $state('Loading the Brutalist playground…');

	/** Replace the server status with the shared shell and release it on navigation. */
	function start(host: HTMLElement): (() => void) | undefined {
		try {
			const dispose = mountPlaygroundShell(host, {
				title,
				script,
				filename: 'brutalist.ts',
				extraModules: {
					'brutalist-district': district,
					'brutalist-stage': stage,
					'brutalist-volumes': volumes
				}
			});
			status = '';
			return dispose;
		} catch (error) {
			status = `Cannot load the playground. ${errorMessage(error)}`;
		}
	}
</script>

<svelte:head>
	<title>{title}</title>
</svelte:head>

<div {@attach start}></div>
{#if status}
	<div class="startup" role="status">
		<p><span id="playground-startup">{status}</span> <a href="/lab/brutalist" data-sveltekit-reload>Reload</a></p>
		<noscript>Enable JavaScript to run this playground.</noscript>
	</div>
{/if}

<style>
	.startup {
		position: fixed;
		inset: 0;
		padding: 2rem;
		background: #1a1e26;
		color: #d7dae0;
		font: 1rem/1.5 system-ui, sans-serif;
		overflow-wrap: anywhere;
	}

	a {
		color: #90c6ff;
	}
</style>
