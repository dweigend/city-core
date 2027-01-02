<!-- Gallery of all demos: searchable sidebar, categories and a thumbnail grid. -->
<script lang="ts">
	import { MediaQuery } from 'svelte/reactivity';
	import { afterNavigate, goto } from '$app/navigation';
	import { page } from '$app/state';
	import {
		type Demo,
		type DemoCategory,
		demoCategories,
		demos,
		filterDemos,
		parseCategory
	} from './demo-catalog.ts';
	import './gallery.css';

	const title = 'Demos · City Core';
	const categories = Object.keys(demoCategories) as DemoCategory[];
	const mobile = new MediaQuery('(max-width: 820px)');

	// Typing outruns navigation, so the field owns the query and the address follows it.
	let query = $state(page.url.searchParams.get('q') ?? '');
	let sidebarChoice = $state<boolean | null>(null);
	let search: HTMLInputElement;

	const category = $derived(parseCategory(page.url.searchParams.get('category')));
	const matches = $derived(filterDemos(query, category));
	const sections = $derived(
		categories
			.map((key) => ({ key, items: matches.filter((demo) => demo.category === key) }))
			.filter(({ items }) => items.length)
	);
	const sidebarOpen = $derived(sidebarChoice ?? !mobile.current);

	afterNavigate(({ type }) => {
		if (type !== 'goto') query = page.url.searchParams.get('q') ?? '';
	});

	function galleryUrl(text: string, selected: DemoCategory | null): string {
		const params = new URLSearchParams();
		if (text.trim()) params.set('q', text.trim());
		if (selected) params.set('category', selected);
		return params.size ? `/?${params}` : '/';
	}

	function updateQuery(text: string): void {
		query = text;
		void goto(galleryUrl(text, category), { replace: true, reset: false });
	}

	function focusSearch(event: KeyboardEvent): void {
		const isTyping = event.target instanceof HTMLInputElement;
		if (event.key !== '/' || isTyping || event.ctrlKey || event.metaKey || event.altKey) return;
		event.preventDefault();
		sidebarChoice = true;
		// The closed sidebar becomes focusable only after the next update.
		requestAnimationFrame(() => search.focus());
	}

	function clearOnEscape(event: KeyboardEvent): void {
		if (event.key !== 'Escape') return;
		if (query) updateQuery('');
		else search.blur();
	}
</script>

<svelte:head>
	<title>{title}</title>
	<meta name="description" content="Editable WebGPU demos of the city-core library." />
</svelte:head>

<svelte:window onkeydown={focusSearch} />

{#snippet categoryLink(key: DemoCategory | null, label: string)}
	
	<a
		class="category"
		href={galleryUrl(query, key)}
		aria-current={category === key ? 'page' : undefined}
		onclick={() => {
			if (mobile.current) sidebarChoice = false;
		}}
	>
		<span>{label}</span>
		<span class="count">{filterDemos(query, key).length}</span>
	</a>
{/snippet}

{#snippet card(demo: Demo)}
	<a class="card" href="/demos/{demo.slug}">
		<span class="thumbnail">
			<span class="placeholder" aria-hidden="true">{demoCategories[demo.category]}</span>
			<img
				src="/demos/{demo.slug}.webp"
				alt=""
				width="480"
				height="300"
				loading="lazy"
				onerror={(event) => event.currentTarget.remove()}
			/>
			{#if demo.webgpuOnly}<span class="badge">WebGPU</span>{/if}
		</span>
		<strong>{demo.title}</strong>
		<span class="description">{demo.description}</span>
	</a>
{/snippet}

<div class="gallery" data-sidebar={sidebarChoice === null ? 'auto' : sidebarOpen}>
	<aside id="gallery-sidebar" aria-label="Demo filters">
		<a class="brand" href="/">city-core <span class="count">{demos.length} demos</span></a>
		<div class="search">
			<input
				type="search"
				placeholder="Search demos"
				aria-label="Search demos"
				autocomplete="off"
				bind:this={search}
				value={query}
				oninput={(event) => updateQuery(event.currentTarget.value)}
				onkeydown={clearOnEscape}
			/>
			<kbd aria-hidden="true">/</kbd>
		</div>
		<nav aria-label="Categories">
			{@render categoryLink(null, 'All demos')}
			{#each categories as key (key)}
				{@render categoryLink(key, demoCategories[key])}
			{/each}
		</nav>
	</aside>
	<main>
		<header>
			<button
				type="button"
				aria-controls="gallery-sidebar"
				aria-expanded={sidebarOpen}
				aria-label="Toggle sidebar"
				onclick={() => {
					sidebarChoice = !sidebarOpen;
				}}>☰</button
			>
			<h1>{category ? demoCategories[category] : 'All demos'}</h1>
			<span class="count" role="status">{matches.length} of {demos.length}</span>
		</header>
		{#each sections as { key, items } (key)}
			<section aria-labelledby="category-{key}">
				<h2 id="category-{key}">{demoCategories[key]}</h2>
				<div class="grid">
					{#each items as demo (demo.slug)}
						{@render card(demo)}
					{/each}
				</div>
			</section>
		{:else}
			<p class="no-results">No demo matches these filters. <a href="/">Show all demos</a></p>
		{/each}
	</main>
</div>
