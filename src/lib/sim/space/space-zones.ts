/** Resolves Grid district ownership and selects the Space generator. */

import type { GridMesh } from '../grid/grid-mesh.ts';
import type { Space } from './space.ts';
import { type DraftCell, packSpaceComplex, type SpaceComplex } from './space-complex.ts';
import type { SpaceInputs } from './space-options.ts';
import { buildStackCells } from './stack-cells.ts';

/** Builds a snapshot using the root's datum and the zones matched by Grid district key. */
export function buildSpaceComplex(
	root: Space,
	mesh: GridMesh,
	bound: boolean,
	readInputs: (zone: Space) => SpaceInputs
): SpaceComplex {
	const zones = new Map<number, SpaceInputs>();
	root.traverse((node) => {
		const space = node as Space;
		if (space === root && !space.district) return;
		const district = matchDistrict(mesh.districtKeys, space.district, space.name, bound);
		if (district === undefined) return;
		if (zones.has(district))
			throw new RangeError(
				`Multiple Space zones bind to district "${mesh.districtKeys[district]}"`
			);
		zones.set(district, readInputs(space));
	});
	if (zones.size === 0 && (!bound || (!root.children.length && !root.district))) {
		const inputs = readInputs(root);
		mesh.districtKeys.forEach((_, index) => {
			zones.set(index, inputs);
		});
	}
	return packSpaceComplex(buildZoneCells(mesh, zones), root.floorHeight, mesh.districtKeys);
}

function buildZoneCells(mesh: GridMesh, zones: ReadonlyMap<number, SpaceInputs>): DraftCell[] {
	for (const { pattern } of zones.values()) {
		if (pattern !== 'stack') throw unsupportedPattern(pattern);
	}
	return buildStackCells(mesh, zones);
}

function unsupportedPattern(pattern: SpaceInputs['pattern']): Error {
	return new Error(`Space pattern "${pattern}" is unavailable until S2`);
}

function matchDistrict(
	keys: readonly string[],
	district: string | undefined,
	name: string,
	bound: boolean
): number | undefined {
	const reference = district ?? name;
	if (!reference) return undefined;
	const exact = keys.indexOf(reference);
	if (exact >= 0) return exact;
	const suffix = `/${reference}`;
	const first = keys.findIndex((key) => key.endsWith(suffix));
	if (first >= 0 && !keys.slice(first + 1).some((key) => key.endsWith(suffix))) return first;
	if (district && bound)
		throw new RangeError(`Space district "${district}" must match one Grid district`);
	return undefined;
}
