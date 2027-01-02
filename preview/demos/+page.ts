/** Sends the bare collection address to the gallery and keeps its search parameters. */

import { redirect } from '@sveltejs/kit';
import type { PageLoad } from './$types';

/** Redirects permanently to the gallery at `/`. */
export const load: PageLoad = ({ url }) => redirect(308, `/${url.search}`);
