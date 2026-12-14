/** Derives one weighted 3D diagram across the volumetric districts and slices it on the world datum. */

import { Vector3 } from 'three/src/math/Vector3.js';
import { locateCell } from '../grid/cell-lookup.ts';
import type { GridMesh } from '../grid/grid-mesh.ts';
import { meshPoints } from '../grid/mesh-boundary.ts';
import { type Bounds, bounds } from '../grid/planar-geometry.ts';
import { createSlices, sampleGround, terrainZone } from './floor-slices.ts';
import { boxPolyhedron, type ConvexCell, minimumVolume } from './polyhedron.ts';
import { cellMetrics } from './polyhedron-metrics.ts';
import { buildSiteTree, clipPowerNeighbors } from './power-neighbors.ts';
import { buildPowerSites, type PowerZone, readPowerZones, tooManyCells } from './power-sites.ts';
import {
	keepInsideCaps,
	type MorphSite,
	morphSite,
	morphStepFactor,
	morphSteps,
	readMorphEdges,
	reflectBand,
	thinSites
} from './site-morph.ts';
import type { DraftCell } from './space-complex.ts';
import { maxCellsPerZone } from './space-options.ts';

/** Builds all occupied volumetric zones against the same global neighbor field. */
export function buildPowerCells(
	mesh: GridMesh,
	options: ReadonlyMap<number, PowerZone['options']>
): DraftCell[] {
	const zones = readPowerZones(mesh, options);
	if (!zones.length) return [];
	const emitted = zones.flatMap((zone) => buildPowerSites(mesh, zone));
	const maxCellSize = Math.max(...zones.map(({ options }) => options.cellSize));
	const edges = readMorphEdges(mesh, zones);
	const retained = zones.length === 1 ? emitted : thinSites(emitted, maxCellSize);
	const occupied = new Set(retained.map(({ zone }) => zone));
	const emptied = zones.find((zone) => !occupied.has(zone));
	if (emptied) throw new RangeError(`Site thinning left zero sites in district "${emptied.key}"`);
	const reflectCaps = zones.some(
		({ bounds }) => bounds[1] !== zones[0].bounds[1] || bounds[4] !== zones[0].bounds[4]
	);
	const sites = retained.map((site) =>
		morphSite(site, edges.get(site.zone.district) ?? [], maxCellSize, reflectCaps)
	);
	const extent = bounds(meshPoints(mesh));
	const steps = Math.max(
		sites.some(({ falloff }) => falloff > 0) ? morphSteps : 0,
		...zones.map(({ options }) => (options.pattern === 'stack' ? 0 : options.relaxSteps))
	);
	const diagram = relaxField(sites, extent, edges, steps, reflectCaps);
	return sliceDiagram(mesh, diagram.sites, diagram.cells);
}

function relaxField(
	sites: readonly MorphSite[],
	extent: Bounds,
	edges: ReturnType<typeof readMorphEdges>,
	steps: number,
	reflectCaps: boolean
) {
	const diagram = (live: readonly MorphSite[], step = Infinity) => {
		const tree = buildSiteTree([
			...live,
			...live.flatMap((site) => reflectBand(site, edges.get(site.zone.district) ?? [], reflectCaps))
		]);
		return live.map((site) =>
			step === Infinity || morphStepFactor(site, step) > 0
				? clipPowerNeighbors(siteBox(extent, site), site, tree)
				: null
		);
	};
	let live = sites;
	for (let step = 0; step < steps; step++) {
		const cells = diagram(live, step);
		live = live.map((site, i) => relaxSite(site, cells[i], morphStepFactor(site, step)));
	}
	return { sites: live, cells: diagram(live) };
}

function siteBox({ min, max }: Bounds, site: MorphSite): ConvexCell {
	const [, low, , , high] = site.zone.bounds;
	return boxPolyhedron([min[0], low, min[1], max[0], high, max[1]], 'border:bounds');
}

function relaxSite(site: MorphSite, cell: ConvexCell | null, factor: number): MorphSite {
	if (!cell || factor === 0) return site;
	const { centroid, volume } = cellMetrics(cell);
	if (volume <= minimumVolume) return site;
	const position = new Vector3(...site.position).lerp(new Vector3(...centroid), factor).toArray();
	return { ...site, position: keepInsideCaps(position, site.zone) };
}

function sliceDiagram(
	mesh: GridMesh,
	sites: readonly MorphSite[],
	cells: readonly (ConvexCell | null)[]
): DraftCell[] {
	const counts = new Map<PowerZone, number>();
	return cells.flatMap((cell, i) => {
		if (!cell) return [];
		const site = sites[i];
		const { zone } = site;
		const drafts = createSlices(cell, site.key, zone.options).map(({ cell, floor, metrics }) => {
			const [x, , z] = metrics.centroid;
			const ground = sampleGround(mesh, locateCell(mesh, x, z), x, z) ?? site.ground;
			return {
				...cell,
				key: zone.options.sliceFloors ? `${site.key}@${floor}` : site.key,
				blockKey: site.key,
				floor,
				districtIndex: zone.district,
				sliced: zone.options.sliceFloors,
				zone: terrainZone(cell, ground),
				center: metrics.centroid,
				volume: metrics.volume
			};
		});
		const count = (counts.get(zone) ?? 0) + drafts.length;
		if (count > maxCellsPerZone) throw tooManyCells(zone.key);
		counts.set(zone, count);
		return drafts;
	});
}
