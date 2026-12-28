/** Builders of the timber, earth, wave-terrace and solar-gallery systems (`G01`–`G07`, `G17`, `G19`, `G20`). */

import type { EcoBuilders } from '../core/eco-layout.ts';
import { buildBambooArch } from './bamboo-arch.ts';
import { buildBambooTubes } from './bamboo-tubes.ts';
import { buildBifoldScreen } from './bifold-screen.ts';
import { buildBrickWave } from './brick-wave.ts';
import { buildHyperboloid } from './hyperboloid.ts';
import { buildJaaliClaustra } from './jaali-claustra.ts';
import { buildRammedEarth } from './rammed-earth.ts';
import { buildSolarGallery } from './solar-gallery.ts';
import { buildTreeColumn } from './tree-column.ts';
import { buildWaveTerrace } from './wave-terrace.ts';

/** Systems without an entry use the neutral shell. */
export const STRUCTURE_BUILDERS: EcoBuilders = Object.freeze({
	'bamboo-arch': buildBambooArch,
	hyperboloid: buildHyperboloid,
	'tree-column': buildTreeColumn,
	'bifold-screen': buildBifoldScreen,
	'jaali-claustra': buildJaaliClaustra,
	'rammed-earth': buildRammedEarth,
	'wave-terrace': buildWaveTerrace,
	'bamboo-tubes': buildBambooTubes,
	'brick-wave': buildBrickWave,
	'solar-gallery': buildSolarGallery
});
