/** Loads the demo scripts on demand and keeps demos/ and the catalog in step. */

import { type Demo, demos } from './demo-catalog.ts';
import type { CompiledScript } from './script-imports.ts';

const scripts = import.meta.glob<CompiledScript>('/demos/*.ts', {
	query: '?playground',
	import: 'default'
});

assertCatalogParity(
	demos.map(({ slug }) => scriptPath(slug)),
	Object.keys(scripts)
);

/** Loads the compiled script of a cataloged demo as its own chunk. */
export function loadDemoScript(slug: Demo['slug']): Promise<CompiledScript> {
	return scripts[scriptPath(slug)]();
}

function scriptPath(slug: string): string {
	return `/demos/${slug}.ts`;
}

/** Fails at module load, and so in `vite build`, when a demo has no file, no entry or two entries. */
function assertCatalogParity(listed: readonly string[], files: readonly string[]): void {
	const problems = [
		...listed.filter((path) => !files.includes(path)).map((path) => `missing file ${path}`),
		...files.filter((path) => !listed.includes(path)).map((path) => `no catalog entry for ${path}`),
		...listed
			.filter((path, i) => listed.indexOf(path) !== i)
			.map((path) => `duplicate entry ${path}`)
	];
	if (problems.length) throw new Error(`Demo catalog mismatch: ${problems.join(', ')}`);
}
