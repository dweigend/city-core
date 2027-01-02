<!-- Runs one demo in the shared playground and releases it when the slug changes. -->
<script lang="ts">
	import { mountPlaygroundShell } from '../../playground-shell.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const title = $derived(`${data.demo.title} · City Core`);

	function mount(host: HTMLElement): () => void {
		const { demo, script } = data;
		return mountPlaygroundShell(host, {
			title,
			script,
			filename: `${demo.slug}.ts`,
			galleryHref: '/'
		});
	}
</script>

<svelte:head>
	<title>{title}</title>
	<meta name="description" content={data.demo.description} />
</svelte:head>

{#key data.demo.slug}
	<div {@attach mount}></div>
{/key}
