/** Resolves Grid district ownership and selects the Space generator. */

import { Grid } from '../grid/city-grid.ts';
import type { GridMesh } from '../grid/grid-mesh.ts';
import { defaults as gridDefaults } from '../grid/grid-options.ts';
import { meshPoints } from '../grid/mesh-boundary.ts';
import { type Bounds, bounds } from '../grid/planar-geometry.ts';
import { fitsCeiling } from './ceiling.ts';
import { buildPowerCells } from './power-cells.ts';
import type { PowerZone } from './power-sites.ts';
import type { Space } from './space.ts';
import type { DraftCell, SpaceComplex } from './space-complex.ts';
import { sameSpaceInputs } from './space-options.ts';
import { packSpaceComplex } from './space-packing.ts';
import { buildStackCells } from './stack-cells.ts';

type ZoneInputs = PowerZone['options'];
let fallbackMesh: GridMesh | undefined;

/** Reads the bound mesh, or uses the shared default flat Grid. */
export function readSpaceGridMesh(grid: Grid | undefined): GridMesh {
	if (grid) return grid.mesh;
	fallbackMesh ??= new Grid().mesh;
	return fallbackMesh;
}

/** Every generated cell, before the ceiling removes any, with the inputs that shaped it. */
export interface SpaceCells {
	readonly mesh: GridMesh;
	readonly zones: ReadonlyMap<number, ZoneInputs>;
	readonly drafts: readonly DraftCell[];
}

/** Generates the zones matched by Grid district key, or returns the previous cells unchanged. */
export function buildSpaceCells(
	root: Space,
	mesh: GridMesh,
	bound: boolean,
	readInputs: (zone: Space) => ZoneInputs,
	previous?: SpaceCells
): SpaceCells {
	const zones = resolveZones(root, mesh, bound, readInputs);
	if (previous?.mesh === mesh && sameZones(previous.zones, zones)) return previous;
	const hasVolumetric = [...zones.values()].some(({ pattern }) => pattern !== 'stack');
	if (hasVolumetric) validateSlices(mesh, zones);
	const drafts = hasVolumetric ? buildPowerCells(mesh, zones) : buildStackCells(mesh, zones);
	return { mesh, zones, drafts };
}

/** Packs the cells below the root's ceiling into a snapshot with the root's datum. */
export function buildSpaceComplex(
	{ ceiling, floorHeight }: Space,
	{ mesh, drafts }: SpaceCells,
	grid: Grid | undefined
): SpaceComplex {
	return packSpaceComplex(
		ceiling ? drafts.filter((cell) => fitsCeiling(cell, ceiling)) : drafts,
		floorHeight,
		mesh.districtKeys,
		readFootprintBounds(mesh, grid)
	);
}

function sameZones(first: SpaceCells['zones'], second: SpaceCells['zones']): boolean {
	return (
		first.size === second.size &&
		[...first].every(([district, inputs]) => {
			const other = second.get(district);
			return other?.seed === inputs.seed && sameSpaceInputs(inputs, other);
		})
	);
}

function resolveZones(
	root: Space,
	mesh: GridMesh,
	bound: boolean,
	readInputs: (zone: Space) => ZoneInputs
): Map<number, ZoneInputs> {
	const zones = new Map<number, ZoneInputs>();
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
	return zones;
}

function validateSlices(mesh: GridMesh, zones: ReadonlyMap<number, ZoneInputs>): void {
	const occupied = new Set(mesh.district);
	const [first, ...others] = [...zones].filter(([district]) => occupied.has(district));
	if (!first) return;
	const conflict = others.find(([, inputs]) => inputs.sliceFloors !== first[1].sliceFloors);
	if (conflict)
		throw new RangeError(
			`sliceFloors must match in power diagram districts "${mesh.districtKeys[first[0]]}" and "${mesh.districtKeys[conflict[0]]}"`
		);
}

function readFootprintBounds(mesh: GridMesh, grid: Grid | undefined): Bounds {
	const points = meshPoints(mesh);
	const { min, max } = bounds(points.length ? points : (grid?.region ?? gridDefaults.region));
	return Object.freeze({ min: Object.freeze(min), max: Object.freeze(max) });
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
