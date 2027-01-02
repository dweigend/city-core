/** Sends every retired `/lab/*` address to the demo that replaced it and keeps its parameters. */

import { error, redirect } from '@sveltejs/kit';
import type { Demo } from '../../demo-catalog.ts';
import type { PageLoad } from './$types';

/** Demo that replaced each lab page, by lab path. */
const replacements = new Map<string, Demo['slug']>([
	['terrain', 'terrain_river'],
	['grid', 'grid_patterns'],
	['space', 'space_ceiling'],
	['space/simple', 'space_basic'],
	['city-flow', 'city_streets'],
	['city-ports', 'city_ports'],
	['skyways', 'skyways_patterns'],
	['skyways-live', 'skyways_live'],
	['brutalist', 'facade_brutalist'],
	['eco', 'facade_eco'],
	['tube', 'facade_tube'],
	['historic', 'facade_historic'],
	['industrial', 'facade_industrial'],
	['spectrum', 'facade_spectrum'],
	['recipes', 'facade_recipes'],
	['flora', 'flora_street']
]);

/** Demo that replaced each scene of the SDK lab, by its `case` parameter. */
const sdkCases = new Map<string | null, Demo['slug']>([
	['1', 'flora_meadow'],
	['2', 'flora_landscape'],
	['3', 'grid_volumes'],
	['4', 'envelope_surfaces'],
	['5', 'envelope_surfaces'],
	['6', 'envelope_stepped'],
	['7', 'flora_house']
]);

/** Redirects permanently to the matching demo, or returns a 404 for an unknown lab path. */
export const load: PageLoad = ({ params, url }) => {
	const isSdk = params.path === 'sdk';
	const slug = isSdk ? sdkCases.get(url.searchParams.get('case')) : replacements.get(params.path);
	if (!slug && !isSdk) error(404, `Unknown lab '${params.path}'`);
	redirect(308, `${slug ? `/demos/${slug}` : '/'}${url.search}`);
};
