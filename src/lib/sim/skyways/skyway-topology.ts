/**
 * Derives coordinate-free UnitRef[] and shortest ground walking GroundLink[] via Paths' Dijkstra.
 * No world coordinates leave this module so external hosts such as city-library stay decoupled.
 */

import type { CityUnit } from '../city/massing.ts';
import type { PathPlan } from '../paths/path-plan.ts';
import type { Junction, Street } from '../paths/street-graph.ts';
import { walkingDistances } from '../paths/walking-distance.ts';
import type { GroundLink, Port, PortRef, UnitRef, Vec2 } from '../ports.ts';
import { compareKeys } from './key-order.ts';

/** Coordinate-free unit and ground walking topology exposed to external simulations. */
export interface SkywayTopology {
	readonly units: readonly UnitRef[];
	readonly ground: readonly GroundLink[];
}

interface UnitAccess {
	readonly unit: string;
	readonly landmass: number;
	readonly street: Street;
	readonly toFrom: number;
	readonly toTo: number;
	readonly station: number;
	readonly offset: number;
}

const limits = { neighbors: 5, maxWalk: 260 } as const;

const blankTopology: SkywayTopology = Object.freeze({
	units: Object.freeze([]),
	ground: Object.freeze([])
});

/** Returns a stable frozen empty SkywayTopology when City or Paths is absent. */
export function emptyTopology(): SkywayTopology {
	return blankTopology;
}

/** Derives coordinate-free UnitRef[] and walking GroundLink[] on dry landmasses. */
export function buildSkywayTopology(
	units: readonly CityUnit[],
	ports: readonly Port[],
	pathPlan: PathPlan
): SkywayTopology {
	if (!units.length) return blankTopology;
	const portsByUnit = groupPortRefs(ports);
	const unitRefs: UnitRef[] = units.map((unit) =>
		Object.freeze({
			key: unit.key,
			landmass: unit.landmass,
			tags: unit.tags,
			ports: Object.freeze(portsByUnit.get(unit.key) ?? [])
		})
	);
	const ground = buildGroundLinks(units, pathPlan);
	return Object.freeze({ units: Object.freeze(unitRefs), ground: Object.freeze(ground) });
}

function groupPortRefs(ports: readonly Port[]): Map<string, PortRef[]> {
	const map = new Map<string, PortRef[]>();
	for (const port of ports) {
		const list = map.get(port.unit) ?? [];
		list.push(
			Object.freeze({ key: port.key, unit: port.unit, kind: port.kind, level: port.level })
		);
		map.set(port.unit, list);
	}
	return map;
}

function buildGroundLinks(units: readonly CityUnit[], pathPlan: PathPlan): GroundLink[] {
	const { network } = pathPlan;
	if (!network.edges.length) return [];
	const treeOf = walkingDistances(network, (edge) => edge.length);
	const openStreets = network.edges.filter((edge) => edge.open && edge.from.land >= 0);
	if (!openStreets.length) return [];
	const accessList = units
		.map((unit) => nearestStreetAccess(unit, openStreets))
		.filter((item): item is UnitAccess => item !== undefined);
	return collectGroundPairs(accessList, treeOf);
}

function nearestStreetAccess(unit: CityUnit, streets: readonly Street[]): UnitAccess | undefined {
	let best: UnitAccess | undefined;
	let bestOffset = Infinity;
	for (const street of streets) {
		if (street.from.land !== unit.landmass) continue;
		const hit = projectOnStreet(unit.center, street);
		if (hit.offset >= bestOffset) continue;
		bestOffset = hit.offset;
		best = {
			unit: unit.key,
			landmass: unit.landmass,
			street,
			toFrom: hit.offset + hit.station * street.length,
			toTo: hit.offset + (1 - hit.station) * street.length,
			station: hit.station,
			offset: hit.offset
		};
	}
	return best;
}

function projectOnStreet(point: Vec2, street: Street): { station: number; offset: number } {
	const ax = street.from.point[0];
	const az = street.from.point[1];
	const dx = street.to.point[0] - ax;
	const dz = street.to.point[1] - az;
	const lenSq = dx * dx + dz * dz;
	const raw = lenSq > 1e-6 ? ((point[0] - ax) * dx + (point[1] - az) * dz) / lenSq : 0;
	const station = Math.max(0, Math.min(1, raw));
	return {
		station,
		offset: Math.hypot(point[0] - (ax + dx * station), point[1] - (az + dz * station))
	};
}

function collectGroundPairs(
	accessList: readonly UnitAccess[],
	treeOf: (origin: Junction) => { readonly distances: Float64Array }
): GroundLink[] {
	const seen = new Set<string>();
	const links: GroundLink[] = [];
	for (const source of accessList) {
		appendUniqueLinks(source, nearestNeighbors(source, accessList, treeOf), seen, links);
	}
	return links;
}

function appendUniqueLinks(
	source: UnitAccess,
	neighbors: readonly { readonly to: string; readonly length: number }[],
	seen: Set<string>,
	links: GroundLink[]
): void {
	for (const item of neighbors) {
		const pair = source.unit < item.to ? `${source.unit}|${item.to}` : `${item.to}|${source.unit}`;
		if (seen.has(pair)) continue;
		seen.add(pair);
		links.push(Object.freeze({ from: source.unit, to: item.to, length: item.length }));
	}
}

function nearestNeighbors(
	source: UnitAccess,
	all: readonly UnitAccess[],
	treeOf: (origin: Junction) => { readonly distances: Float64Array }
): { readonly to: string; readonly length: number }[] {
	const fromTree = treeOf(source.street.from).distances;
	const toTree = treeOf(source.street.to).distances;
	const hits: { to: string; length: number }[] = [];
	for (const other of all) {
		if (other.unit === source.unit || other.landmass !== source.landmass) continue;
		const dist = walkBetween(source, other, fromTree, toTree);
		if (dist <= limits.maxWalk) hits.push({ to: other.unit, length: Math.round(dist * 100) / 100 });
	}
	hits.sort((a, b) => a.length - b.length || compareKeys(a.to, b.to));
	return hits.slice(0, limits.neighbors);
}

function walkBetween(
	a: UnitAccess,
	b: UnitAccess,
	fromTree: Float64Array,
	toTree: Float64Array
): number {
	const viaNodes = Math.min(
		a.toFrom + fromTree[b.street.from.index] + b.toFrom,
		a.toFrom + fromTree[b.street.to.index] + b.toTo,
		a.toTo + toTree[b.street.from.index] + b.toFrom,
		a.toTo + toTree[b.street.to.index] + b.toTo
	);
	if (a.street !== b.street) return viaNodes;
	return Math.min(
		viaNodes,
		a.offset + b.offset + Math.abs(a.station - b.station) * a.street.length
	);
}
