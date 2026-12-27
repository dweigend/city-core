<!-- Keeps the study visible during hydration and releases its playground on navigation. -->
<script lang="ts">
	import script from './brutalist-script.txt?raw';

	const title = 'Brutalist · City Core';
	let status = $state('Loading the Brutalist playground…');

	/** Load the editor and renderer after the server-rendered status is visible. */
	function start(host: HTMLElement): () => void {
		let stopped = false;
		let dispose: (() => void) | undefined;
		Promise.all([
			import('../../playground-shell.ts'),
			import('./brutalist-district.ts'),
			import('./brutalist-stage.ts'),
			import('./brutalist-volumes.ts')
		])
			.then(([{ mountPlaygroundShell }, district, stage, volumes]) => {
				if (stopped) return;
				dispose = mountPlaygroundShell(host, {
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
			})
			.catch((error: unknown) => {
				status = `Cannot load the playground. ${error instanceof Error ? error.message : error}`;
			});
		return () => {
			stopped = true;
			dispose?.();
		};
	}
</script>

<svelte:head>
	<title>{title}</title>
</svelte:head>

<div {@attach start}></div>
{#if status}
	<div class="startup" role="status">
		<p>{status} <a href="/lab/brutalist" data-sveltekit-reload>Reload</a></p>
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
