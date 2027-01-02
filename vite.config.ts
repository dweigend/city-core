/** Runs the preview independently of the standalone Vite roots under experiments/. */

import adapter from '@sveltejs/adapter-auto';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vite';
import { compileScript } from './preview/script-imports.ts';

export default defineConfig({
	server: {
		allowedHosts: ['.ts.net'],
		watch: { ignored: ['**/experiments/**'] }
	},
	preview: { allowedHosts: ['.ts.net'] },
	// SvelteKit supplies the positive route entries.
	optimizeDeps: { entries: ['!experiments/**'] },
	plugins: [
		{
			name: 'playground-script',
			enforce: 'pre',
			async load(id) {
				if (!/\.(ts|txt)\?playground$/.test(id)) return;
				const path = id.split('?')[0];
				this.addWatchFile(path);
				const source = await this.fs.readFile(path, { encoding: 'utf8' });
				return `export default ${JSON.stringify(await compileScript(source))};`;
			}
		},
		sveltekit({
			files: {
				routes: 'preview',
				appTemplate: 'preview/app.html'
			},
			compilerOptions: {
				// Force runes mode for the project, except for libraries. Can be removed in svelte 6.
				runes: ({ filename }) =>
					filename.split(/[/\\]/).includes('node_modules') ? undefined : true
			},

			// adapter-auto only supports some environments, see https://svelte.dev/docs/kit/adapter-auto for a list.
			// If your environment is not supported, or you settled on a specific environment, switch out the adapter.
			// See https://svelte.dev/docs/kit/adapters for more information about adapters.
			adapter: adapter()
		})
	]
});
