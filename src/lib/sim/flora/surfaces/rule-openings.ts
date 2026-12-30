/** Finds openings in the leaf parts of rule grammars such as `recipes` and `spectrum`. */

import type { Envelope } from '../../envelope/envelope.ts';
import type { Scope } from '../../envelope/envelope-scope.ts';
import { prepareCellContexts } from '../../grammars/spectrum/spectrum-clearance.ts';
import { createCellPose, solveCellPose } from '../../grammars/spectrum/spectrum-pose.ts';
import { extractSpectrum } from '../../grammars/spectrum/spectrum-schema.ts';
import type { Vec2 } from '../../ports.ts';
import type { SurfaceRect, WallOpening } from '../contracts/surfaces.ts';

/** Leaf names that mark a way into the building. */
const DOOR_LABEL = /door|portal|entry/i;
/** Openness of a Spectrum cell from which it counts as an opening. */
const MIN_HOLLOW = 0.1;
/** Narrower openings in meters count as solid wall. */
const MIN_WIDTH = 0.15;

/** Openings of every wall by wall key, in the frame of its root scope. */
export function readRuleOpenings(envelope: Envelope): ReadonlyMap<string, readonly WallOpening[]> {
	const roots = new Map(envelope.roots.map((root) => [root.context.wallKey, root]));
	const openings = new Map<string, WallOpening[]>();
	const cells = spectrumApertures(envelope);
	for (const scope of envelope.scopes) {
		const { wallKey } = scope.context;
		const root = roots.get(wallKey);
		const share = cells.get(scope) ?? (isGlazed(scope) ? 1 : 0);
		// Leaves of the top story also carry `isTierTop`; only on a root it means a roof.
		if (!root || root.context.isTierTop || share === 0) continue;
		const rect = shrink(projectScope(scope, root), share);
		if (Math.min(rect.u1 - rect.u0, rect.v1 - rect.v0) < MIN_WIDTH) continue;
		const kind = DOOR_LABEL.test(scope.label) ? 'door' : 'window';
		const list = openings.get(wallKey) ?? [];
		list.push({ kind, ...rect });
		openings.set(wallKey, list);
	}
	return openings;
}

function isGlazed({ part }: Scope): boolean {
	return part?.part === 'opening' || Boolean(part?.material?.startsWith('glass'));
}

/** Open share of each Spectrum cell along both axes; closed cells are left out. */
function spectrumApertures({ scopes, params, seed }: Envelope): ReadonlyMap<Scope, number> {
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

function projectScope(scope: Scope, root: Scope): SurfaceRect {
	const [width, height] = scope.size;
	const corner = [0, 1, 2].map((axis) => scope.origin[axis] - root.origin[axis]);
	const [u, v] = [root.u, root.v].map((side) =>
		side.reduce((sum, value, axis) => sum + value * corner[axis], 0)
	);
	const [left, right] = [
		Math.min(0, scope.topOffset),
		Math.max(width, scope.topOffset + scope.topSpan)
	];
	return { u0: u + left, v0: v, u1: u + right, v1: v + height };
}

function shrink({ u0, v0, u1, v1 }: SurfaceRect, share: number): SurfaceRect {
	const inset: Vec2 = [((u1 - u0) * (1 - share)) / 2, ((v1 - v0) * (1 - share)) / 2];
	return { u0: u0 + inset[0], v0: v0 + inset[1], u1: u1 - inset[0], v1: v1 - inset[1] };
}
