/**
 * Derives dry ground docking ports along open street flanks for elevated off-ramps and access.
 * Ports sit on the lateral street borders rather than the centerline so future ramps peel off
 * tangentially without cutting across active pedestrian lanes.
 */

import type { Port } from '../ports.ts';
import type { TerrainSurface } from '../terrain/terrain-surface.ts';
import { sampleGround } from '../terrain/waterline.ts';
import type { PathNetwork, Street } from './street-graph.ts';
import type { StreetWidth } from './street-widths.ts';

const groundPortLimits = {
	minStreetLength: 6,
	splitLength: 24,
	maxWidth: 4,
	minWidth: 1.8,
	headroom: 4,
	datumFloorHeight: 4,
	waterOffset: 0.4
} as const;

/** Builds deterministic dry ground ports along the flanks of open non-bridge streets. */
export function streetPorts(
	network: PathNetwork,
	widths: readonly StreetWidth[],
	surface: TerrainSurface
): readonly Port[] {
	const ports: Port[] = [];
	for (const edge of network.edges) {
		if (!edge.open || edge.rank === 'bridge' || edge.from.land < 0) continue;
		if (edge.length < groundPortLimits.minStreetLength) continue;
		appendStreetFlanks(ports, edge, widths[edge.index], surface);
	}
	return Object.freeze(ports);
}

function appendStreetFlanks(
	ports: Port[],
	edge: Street,
	width: StreetWidth,
	surface: TerrainSurface
): void {
	const dx = edge.to.point[0] - edge.from.point[0];
	const dz = edge.to.point[1] - edge.from.point[1];
	const length = Math.hypot(dx, dz);
	if (length < groundPortLimits.minStreetLength) return;
	const tx = dx / length;
	const tz = dz / length;
	const fractions = edge.length >= groundPortLimits.splitLength ? [0.33, 0.67] : [0.5];
	const opening = Math.max(
		groundPortLimits.minWidth,
		Math.min(groundPortLimits.maxWidth, length * 0.35)
	);
	for (let i = 0; i < fractions.length; i++) {
		emitFlankPair(ports, edge, width, surface, fractions[i], i, tx, tz, opening);
	}
}

function emitFlankPair(
	ports: Port[],
	edge: Street,
	width: StreetWidth,
	surface: TerrainSurface,
	fraction: number,
	station: number,
	tx: number,
	tz: number,
	opening: number
): void {
	const cx = edge.from.point[0] + (edge.to.point[0] - edge.from.point[0]) * fraction;
	const cz = edge.from.point[1] + (edge.to.point[1] - edge.from.point[1]) * fraction;
	const sides = [
		{ name: 'left', nx: -tz, nz: tx, offset: width.left },
		{ name: 'right', nx: tz, nz: -tx, offset: width.right }
	] as const;
	for (const side of sides) {
		const px = cx + side.nx * side.offset;
		const pz = cz + side.nz * side.offset;
		const ground = sampleGround(surface, [px, pz]);
		if (ground.gap < 0) continue;
		const probeX = px + side.nx * groundPortLimits.waterOffset;
		const probeZ = pz + side.nz * groundPortLimits.waterOffset;
		if (sampleGround(surface, [probeX, probeZ]).gap < 0) continue;
		const y = ground.height;
		ports.push(
			Object.freeze({
				key: `${edge.key}/ground-${side.name}-${station}`,
				unit: edge.key,
				kind: 'ground',
				level: Math.round(y / groundPortLimits.datumFloorHeight),
				point: Object.freeze([px, y, pz] as const),
				normal: Object.freeze([side.nx, 0, side.nz] as const),
				width: opening,
				headroom: groundPortLimits.headroom,
				landmass: edge.from.land
			})
		);
	}
}
