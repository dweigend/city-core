/** Derives one weighted 3D diagram across active zones, clips it to conformal pieces and slices it. */

import { Vector3 } from 'three/src/math/Vector3.js';
import { locateCell } from '../grid/cell-lookup.ts';
import type { GridMesh } from '../grid/grid-mesh.ts';
import {
	buildDomainPieces,
	clipCellToPieces,
	type DomainPiece,
	domainBounds
} from './domain-pieces.ts';
import { createSlices, sampleGround, terrainZone } from './floor-slices.ts';
import { boxPolyhedron, type ConvexCell, minimumVolume } from './polyhedron.ts';
import { cellMetrics } from './polyhedron-metrics.ts';
import { buildSiteTree, clipPowerNeighbors } from './power-neighbors.ts';
import { buildPowerSites, type PowerZone, readPowerZones, tooManyCells } from './power-sites.ts';
import {
	type MorphSite,
	morphSite,
	morphStepFactor,
	morphSteps,
	readMorphEdges,
	thinSites
} from './site-morph.ts';
import type { DraftCell } from './space-complex.ts';
import { maxCellsPerZone } from './space-options.ts';

type ClippedFragment = { readonly cell: ConvexCell; readonly piece: DomainPiece };

/** Builds all occupied volumetric zones against the same global neighbor field. */
export function buildPowerCells(
	mesh: GridMesh,
	options: ReadonlyMap<number, PowerZone['options']>
): DraftCell[] {
	const zones = readPowerZones(mesh, options);
	if (!zones.length) return [];
	const pieces = buildDomainPieces(mesh, zones);
	if (!pieces.length) return [];
	const emitted = zones.flatMap((zone) => buildPowerSites(mesh, zone));
	const maxCellSize = Math.max(...zones.map(({ options }) => options.cellSize));
	const seams = readMorphEdges(mesh, zones);
	const retained = zones.length === 1 ? emitted : thinSites(emitted, maxCellSize);
	const occupied = new Set(retained.map(({ zone }) => zone));
	const emptied = zones.find((zone) => !occupied.has(zone));
	if (emptied) throw new RangeError(`Site thinning left zero sites in district "${emptied.key}"`);
	const sites = retained.map((site) =>
		morphSite(site, seams.get(site.zone.district) ?? [], maxCellSize)
	);
	const steps = Math.max(
		sites.some(({ falloff }) => falloff > 0) ? morphSteps : 0,
		...zones.map(({ options }) => (options.pattern === 'stack' ? 0 : options.relaxSteps))
	);
	const diagram = relaxField(sites, pieces, steps);
	const zoneByDistrict = new Map(zones.map((zone) => [zone.district, zone]));
	return sliceDiagram(mesh, diagram.sites, diagram.fragments, pieces.length, zoneByDistrict);
}

function relaxField(sites: readonly MorphSite[], pieces: readonly DomainPiece[], steps: number) {
	const globalBox = boxPolyhedron(domainBounds(pieces), 'border:bounds');
	const diagram = (live: readonly MorphSite[], step = Infinity): ClippedFragment[][] => {
		const tree = buildSiteTree(live);
		return live.map((site) => {
			if (step !== Infinity && morphStepFactor(site, step) === 0) return [];
			const raw = clipPowerNeighbors(globalBox, site, tree);
			return raw ? clipCellToPieces(raw, site.key, pieces) : [];
		});
	};
	let live = sites;
	for (let step = 0; step < steps; step++) {
		const fragments = diagram(live, step);
		live = live.map((site, i) => relaxSite(site, fragments[i], morphStepFactor(site, step)));
	}
	return { sites: live, fragments: diagram(live) };
}

function relaxSite(
	site: MorphSite,
	fragments: readonly ClippedFragment[],
	factor: number
): MorphSite {
	if (!fragments.length || factor === 0) return site;
	let totalVolume = 0;
	let sumX = 0;
	let sumY = 0;
	let sumZ = 0;
	for (const { cell } of fragments) {
		const { centroid, volume } = cellMetrics(cell);
		if (volume <= minimumVolume) continue;
		totalVolume += volume;
		sumX += centroid[0] * volume;
		sumY += centroid[1] * volume;
		sumZ += centroid[2] * volume;
	}
	if (totalVolume <= minimumVolume) return site;
	const target = new Vector3(sumX / totalVolume, sumY / totalVolume, sumZ / totalVolume);
	const position = new Vector3(...site.position).lerp(target, factor).toArray();
	return { ...site, position };
}

function sliceDiagram(
	mesh: GridMesh,
	sites: readonly MorphSite[],
	fragmentsBySite: readonly ClippedFragment[][],
	pieceCount: number,
	zoneByDistrict: ReadonlyMap<number, PowerZone>
): DraftCell[] {
	const counts = new Map<PowerZone, number>();
	return fragmentsBySite.flatMap((fragments, i) =>
		fragments.flatMap((fragment) =>
			sliceFragment(mesh, sites[i], fragment, pieceCount, zoneByDistrict, counts)
		)
	);
}

function sliceFragment(
	mesh: GridMesh,
	site: MorphSite,
	{ cell, piece }: ClippedFragment,
	pieceCount: number,
	zoneByDistrict: ReadonlyMap<number, PowerZone>,
	counts: Map<PowerZone, number>
): DraftCell[] {
	const fragmentKey = pieceCount === 1 ? site.key : `${site.key}:p${piece.index}`;
	const districtIndex = resolveDistrict(mesh, cell, site, piece);
	const ownerZone = zoneByDistrict.get(districtIndex) ?? site.zone;
	const drafts = createSlices(cell, fragmentKey, ownerZone.options).map(
		({ cell: slab, floor, metrics }) => {
			const [x, , z] = metrics.centroid;
			const ground = sampleGround(mesh, locateCell(mesh, x, z), x, z) ?? site.ground;
			return {
				...slab,
				key: ownerZone.options.sliceFloors ? `${fragmentKey}@${floor}` : fragmentKey,
				blockKey: site.key,
				floor,
				districtIndex,
				sliced: ownerZone.options.sliceFloors,
				zone: terrainZone(slab, ground),
				center: metrics.centroid,
				volume: metrics.volume
			};
		}
	);
	const count = (counts.get(ownerZone) ?? 0) + drafts.length;
	if (count > maxCellsPerZone) throw tooManyCells(ownerZone.key);
	counts.set(ownerZone, count);
	return drafts;
}

function resolveDistrict(
	mesh: GridMesh,
	cell: ConvexCell,
	site: MorphSite,
	piece: DomainPiece
): number {
	if (piece.districts.size === 1) return piece.districts.values().next().value as number;
	if (piece.districts.has(site.zone.district)) return site.zone.district;
	const [x, , z] = cellMetrics(cell).centroid;
	const column = locateCell(mesh, x, z);
	return column >= 0 ? mesh.district[column] : site.zone.district;
}
