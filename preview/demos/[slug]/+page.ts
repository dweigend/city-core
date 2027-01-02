/** Resolves the demo of a deep link and loads its script before the page mounts. */

import { error } from '@sveltejs/kit';
import { findDemo } from '../../demo-catalog.ts';
import { loadDemoScript } from '../../demo-scripts.ts';
import type { PageLoad } from './$types';

/** Returns the catalog entry and compiled script, or a 404 for an unknown slug. */
export const load: PageLoad = async ({ params }) => {
	const demo = findDemo(params.slug);
	if (!demo) error(404, `Unknown demo '${params.slug}'`);
	return { demo, script: await loadDemoScript(demo.slug) };
};
