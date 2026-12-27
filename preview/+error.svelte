<!-- SvelteKit catches route chunk failures before the playground can mount. -->
<script lang="ts">
	import { page } from '$app/state';
</script>

<p role="alert">
	Cannot load {page.url.pathname}. {page.status} {page.error?.message}.
	<a href={page.url.href} data-sveltekit-reload>Reload</a>
</p>
