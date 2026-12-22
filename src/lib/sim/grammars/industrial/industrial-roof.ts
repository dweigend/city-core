/** Earcut decks and parapets of roofs and setback terraces, and floor slabs behind clear glass. */

import { Earcut } from 'three/src/extras/Earcut.js';
import * as mitre from '../../envelope/ring-mitre.ts';
import * as planar from '../../grid/planar-geometry.ts';
import { PointPool } from '../../grid/point-pool.ts';
import { groupComponents, membership, partition, trace } from '../../grid/region-boundary.ts';
import type { Vec2, Vec3 } from '../../ports.ts';
import { insetCorner } from './industrial-courses.ts';
import { type IndustrialMeshWriter, PAINTS, type Paint } from './industrial-mesh.ts';
import { type RunJoints, WallEdge } from './industrial-sections.ts';
import type { TierSite } from './industrial-tier-site.ts';
import { neighbors, type Range, type TierLattice } from './industrial-topology.ts';

type Ring = planar.Ring;

/** Face directions of horizontal decks. */
const SKYWARD: Vec3 = [0, 1, 0];
export const DOWNWARD: Vec3 = [0, -1, 0];

/** Height of a roof parapet's wall course in meters. */
export const ROOF_PARAPET = 0.65;
/** Terrace course, coping height, shortest length, and terrace width that clears the tier above. */
const PARAPET = { terrace: 0.55, coping: 0.09, minLength: 0.18, minDeck: 0.4 } as const;
/** Rounding slack in meters that lets a terrace of exactly `minDeck` clear. */
const ROUNDING = 1e-9;
/** Meters within which a deck edge follows its wall; far 32-bit rings need the slack. */
const ON_WALL = 1e-3;
/** Largest thickness of an interior floor in meters and its share of the storey. */
const FLOOR = { depth: 0.14, share: 0.08 } as const;
/** Inset of an interior floor from the wall face, and its largest share of the mean radius. */
const INSET = { depth: 0.22, share: 0.2 } as const;

/** Height of the parapet including its coping above the deck in meters. */
export function parapetRise(tier: TierLattice): number {
	return (tier.volume.isTerrace ? PARAPET.terrace : ROOF_PARAPET) + PARAPET.coping;
}

/** Rise of a distant deck that replaces the parapet, or zero where a tier above meets the wall. */
export function distantRise(tier: TierLattice, cover: readonly TierLattice[]): number {
	const { volume, deck } = tier;
	const isClear = (upper: Ring) =>
		Math.min(ringGap(upper, deck), ringGap(deck, upper)) >= PARAPET.minDeck - ROUNDING;
	const clear = !volume.openTop && tiersAbove(cover, volume.topY).every(isClear);
	return clear ? ROOF_PARAPET + PARAPET.coping : 0;
}

/** Emits the deck around the tiers above. A crown has no parapet and takes the coping tone. */
export function emitRoof(site: TierSite): void {
	const { tier, build } = site;
	const { cover, lod, opaque } = build;
	if (tier.volume.openTop) return;
	const y = tier.volume.topY + (cover && lod === 2 ? distantRise(tier, cover) : 0);
	const deck = exposedDeck(tier.deck, tiersAbove(cover ?? [], y));
	const paint = cover ? PAINTS.roof : PAINTS.cap;
	for (const component of deck) emitDeck(opaque, component, y, SKYWARD, paint);
	if (cover && lod < 2) emitParapets(site, deck);
}

/** Triangulates a horizontal deck with optional holes and an explicit up or down orientation. */
export function emitDeck(
	mesh: IndustrialMeshWriter,
	rings: planar.Shape,
	y: number,
	outward: Vec3,
	paint: Paint
): void {
	const points = rings.flat();
	const holes = rings.slice(1).map((_, i) => rings.slice(0, i + 1).flat().length);
	const [originX, originZ] = mitre.ringCentroid(rings[0]);
	const vertex = ([x, z]: Vec2) => slabVertex([x, z], y, [x - originX, z - originZ]);
	const indices = Earcut.triangulate(points.flat(), holes.length ? holes : undefined);
	for (let i = 0; i < indices.length; i += 3) {
		const [a, b, c] = indices.slice(i, i + 3).map((index) => vertex(points[index]));
		mesh.quad([a, b, c, c], outward, paint);
	}
}

/** Emits storey floor slabs inside the wall shell. */
export function emitInteriorFloors({ tier, build }: TierSite): void {
	const { storeys, reference } = tier;
	const mesh = build.opaque;
	for (const [i, storey] of storeys.slice(0, -1).entries()) {
		const depth = Math.min(FLOOR.depth, (storeys[i + 1] - storey) * FLOOR.share);
		const top = i === 0 ? storey + depth : storey;
		const bottom = i === 0 ? storey : top - Math.min(depth, (top - storeys[i - 1]) * FLOOR.share);
		const [lower, upper] = [bottom, top].map((y) => insetSlab(tier.section(y)));
		emitDeck(mesh, [upper], top, SKYWARD, PAINTS.interior);
		emitDeck(mesh, [lower], bottom, DOWNWARD, PAINTS.interior);
		for (const edge of upper.keys()) {
			const [, next] = neighbors(upper, edge);
			const [x, z] = mitre.edgeNormal(upper, edge, reference);
			const [a, b] = [slabVertex(lower[edge], bottom), slabVertex(lower[next], bottom)];
			const [c, d] = [slabVertex(upper[next], top), slabVertex(upper[edge], top)];
			mesh.quad([a, b, c, d], [x, 0, z], PAINTS.interior);
		}
	}
}

function slabVertex([x, z]: Vec2, y: number, uv: Vec2 = [x, z]) {
	return { position: [x, y, z], uv } as const;
}

/** Insets a slab footprint; keeps the source section if the inset pinches through itself. */
function insetSlab(ring: Ring): Ring {
	const inset = Math.min(INSET.depth, mitre.ringMeanRadius(ring) * INSET.share);
	const inner = ring.map((_, corner) => insetCorner(ring, corner, inset));
	if (mitre.ringSignedArea2(inner) >= 0 || mitre.isSelfIntersectingRing(inner)) return ring;
	const runs = [ring, inner].map((outline) =>
		planar.edges(outline).map(([start, end]) => planar.subtract(end, start))
	);
	return runs[0].every((run, i) => planar.dot(runs[1][i], run) > 0) ? inner : ring;
}

/** Sections at `y` of every tier that stands on or passes through that elevation. */
function tiersAbove(tiers: readonly TierLattice[], y: number): Ring[] {
	const above = tiers.filter(({ volume }) => volume.bottomY <= y && volume.topY > y);
	return above.map((tier) => tier.section(y));
}

/** Shortest distance from the corners of one ring to the edges of another in meters. */
function ringGap(corners: Ring, ring: Ring): number {
	const gap = ([x, z]: Vec2, [[startX, startZ], [endX, endZ]]: planar.Edge) => {
		const [run, rise] = [endX - startX, endZ - startZ];
		const along = (x - startX) * run + (z - startZ) * rise;
		const share = Math.min(1, Math.max(0, along / (run * run + rise * rise || 1)));
		return Math.hypot(x - startX - run * share, z - startZ - rise * share);
	};
	const sides = planar.edges(ring);
	return Math.min(...corners.flatMap((corner) => sides.map((edge) => gap(corner, edge))));
}

/** Parapets along the exposed deck edges. Fully exposed neighbors share a mitred corner. */
function emitParapets(site: TierSite, deck: readonly planar.Shape[]): void {
	const { tier } = site;
	const boundary = deck.flatMap(([outline]) => planar.edges(outline));
	const walls = [...tier.edgeRoles.keys()].map((edge) => site.wall(edge, tier.volume.topY));
	const exposed = walls.map((wall) => spansOnEdge(wall, boundary));
	const isWhole = ([start, end]: Range) => start === 0 && end === 1;
	for (const { edge, y, previous, next } of walls) {
		for (const span of exposed[edge]) {
			const joint = (neighbor: number) =>
				isWhole(span) && exposed[neighbor].some(isWhole) ? 'mitre' : 0;
			emitParapet(site, new WallEdge(tier, edge, y, span), [joint(previous), joint(next)]);
		}
	}
}

/** Intervals of a wall in edge fractions that are part of the deck boundary. */
function spansOnEdge(wall: WallEdge, boundary: readonly planar.Edge[]): Range[] {
	const { width, outward, tangent } = wall;
	const origin = wall.point(0);
	if (width < PARAPET.minLength) return [];
	const along = ([x, z]: Vec2) => {
		const [dx, dz] = [x - origin.x, z - origin.z];
		if (Math.abs(outward.x * dx + outward.z * dz) > ON_WALL) return NaN;
		return (tangent.x * dx + tangent.z * dz) / width;
	};
	return boundary.flatMap(([a, b]) => {
		const [start, end] = [along(a), along(b)].sort((a, b) => a - b);
		const low = start * width < ON_WALL ? 0 : start;
		const high = (1 - end) * width < ON_WALL ? 1 : end;
		return (high - low) * width > PARAPET.minLength ? [[low, high] as const] : [];
	});
}

/** Wall course under a coping that projects on both sides, unless a party line is in the way. */
function emitParapet({ tier, members, open }: TierSite, wall: WallEdge, joints: RunJoints): void {
	const height = parapetRise(tier) - PARAPET.coping;
	const thickness = Math.min(0.31, wall.width * 0.32);
	members.band(wall.band([-thickness, 0], joints), height, 'wall');
	const lip = Math.min(0.07, thickness * 0.3);
	const projecting = [-thickness - lip, lip] as const;
	const coping = wall.band(projecting, joints);
	const free = open.has(wall.edge) && members.fits(coping);
	const flush = free ? coping : wall.band([projecting[0], 0], joints);
	members.band(flush, PARAPET.coping, 'trim', height);
}

/** Subtracts the covering tiers from a deck and returns its components with their holes. */
function exposedDeck(ring: Ring, cover: planar.Shape): planar.Shape[] {
	if (!cover.length) return [[ring]];
	// Grid's planar boundary predicates use positive winding in the XZ plane.
	const outlines = [ring, ...cover].map((outline) => [...outline].reverse());
	const sides = outlines.map(planar.edges);
	const pool = new PointPool(outlines.flat());
	const boundary = partition(sides.flat(), pool).flatMap(({ edge, sources }): planar.Edge[] => {
		const [base, ...covers] = outlines.map((outline, i) =>
			membership([outline], sides[i], edge, pool.epsilon, sources)
		);
		const [left, right] = base.map((inside, i) => inside && !covers.some((side) => side[i]));
		if (left === right) return [];
		return [left ? edge : [edge[1], edge[0]]];
	});
	return groupComponents(trace(boundary));
}
