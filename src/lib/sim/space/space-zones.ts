/** Resolves Grid district ownership and selects the Space generator. */

import type { GridMesh } from '../grid/grid-mesh.ts';
import { readDistrictDomains } from './district-domain.ts';
import { refineSharedEdges } from './edge-refinement.ts';
import { buildPowerCells, samplePowerSites } from './power-cells.ts';
import { pieceInterfaces, readSpaceBorders } from './seam-segments.ts';
import { stitchSpaceSeams } from './seam-stitch.ts';
import { stitchSnappedPortals } from './snapped-portals.ts';
import type { Space } from './space.ts';
import type { SpaceComplex } from './space-complex.ts';
import type { SpaceInputs } from './space-options.ts';
import { packSpaceComplex } from './space-packing.ts';
import { buildStackCells } from './stack-cells.ts';

interface ZoneInputs extends SpaceInputs {
	readonly seed: number;
}

/** Builds a snapshot using the root's datum and the zones matched by Grid district key. */
export function buildSpaceComplex(
	root: Space,
	mesh: GridMesh,
	bound: boolean,
	readInputs: (zone: Space) => ZoneInputs
): SpaceComplex {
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
	return packZones(mesh, zones, root.floorHeight);
}

function packZones(
	mesh: GridMesh,
	zones: ReadonlyMap<number, ZoneInputs>,
	floorHeight: number
): SpaceComplex {
	const borders = readSpaceBorders(mesh);
	const domains = readDistrictDomains(borders, zones);
	const sampled = Array.from(domains).flatMap(([district, domain]) => {
		const options = zones.get(district);
		return options
			? [{ district, domain, options, sites: samplePowerSites(domain, options, options.seed) }]
			: [];
	});
	const cells = buildStackCells(borders, zones);
	const partitioned = new Set<number>();
	for (const { district, domain, options, sites } of sampled) {
		if (domain.parts[0].key !== undefined) partitioned.add(district);
		cells.push(...buildPowerCells(mesh, district, domain, options, sites));
	}
	stitchSnappedPortals(cells);
	const segments = [...pieceInterfaces(borders, partitioned), ...borders.seams];
	return packSpaceComplex(
		refineSharedEdges(stitchSpaceSeams(cells, segments)),
		floorHeight,
		mesh.districtKeys
	);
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
