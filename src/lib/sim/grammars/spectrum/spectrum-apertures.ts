/** Reads how far the cells of a Spectrum facade open, without building their geometry. */

import type { Envelope } from '../../envelope/envelope.ts';
import type { Scope } from '../../envelope/envelope-scope.ts';
import { prepareCellContexts } from './spectrum-clearance.ts';
import { createCellPose, solveCellPose } from './spectrum-pose.ts';
import { extractSpectrum } from './spectrum-schema.ts';

/** Openness of a cell from which it counts as an opening. */
const MIN_HOLLOW = 0.1;

/** Open share of every Spectrum cell along both axes, zero for closed cells. */
export function spectrumApertures({ scopes, params, seed }: Envelope): ReadonlyMap<Scope, number> {
	const cells = scopes.filter(({ part }) => part?.part === 'spectrum');
	if (cells.length === 0) return new Map();
	const coordinates = extractSpectrum(params);
	const pose = createCellPose();
	return new Map(
		prepareCellContexts(cells, seed).map((context) => {
			const { hollow, tip } = solveCellPose(context, coordinates, pose);
			return [context.scope, hollow > MIN_HOLLOW ? tip * hollow ** 0.88 : 0];
		})
	);
}
