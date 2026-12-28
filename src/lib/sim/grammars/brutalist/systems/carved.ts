/** Subtracts convex oblique voids from a monolithic body: `solid = body \ (void 1 ∪ void 2 ∪ …)`. */

import { Vector2 } from 'three/src/math/Vector2.js';
import { Vector3 } from 'three/src/math/Vector3.js';
import { hashSeed } from '../../../seeded-random.ts';
import type { FacadeLod, FacadeMesh } from '../../facade/facade-types.ts';
import { aperturePane } from '../core/aperture-pane.ts';
import { writeAperturePanel } from '../core/aperture-panel.ts';
import {
	type FoldBounds,
	foldBounds,
	type SurfacePoint,
	type WallFrame,
	wallPoint
} from '../core/brutalist-frame.ts';
import { DOWN, PLINTH, patch, UP, WALL } from '../core/brutalist-patch.ts';
import { wallFrames } from '../core/brutalist-ring.ts';
import type { BrutalistTier, TierDesign } from '../core/brutalist-tier.ts';
import { outline } from '../core/brutalist-writer.ts';
import { carveContour } from '../core/carved-contour.ts';
import { facetPoint } from '../core/drum-shell.ts';
import {
	type FoldSite,
	type FoldWall,
	finishFold,
	flatStations,
	foldSite
} from '../core/fold-site.ts';
import { foldRing } from '../core/fold-wall.ts';
import { glazingStyle } from '../core/glazing-seat.ts';
import { buildPodium } from '../core/podium.ts';
import { roofDeck } from '../core/roof-deck.ts';
import { type CarvedVoid, carvedVoids } from './carved-voids.ts';
import { cutWindows, wallWindows } from './carved-windows.ts';

/** Vertices closer to a wall plane, in meters, belong to a mouth. */
const ON_PLANE = 1e-6;
const CORES = [3.75, 2.45] as const;

/** One tier with its voids and the shared window depth. */
interface CarvedSite extends FoldSite {
	readonly voids: readonly CarvedVoid[];
	readonly bounds: FoldBounds;
	readonly design: TierDesign;
	readonly depth: number;
	readonly seed: number;
	readonly lod: FacadeLod;
}

/** Builds the carved body with a flat roof; `cut: 0` leaves it whole. */
export function buildCarved(tier: BrutalistTier, design: TierDesign, lod: FacadeLod): FacadeMesh {
	const { seed } = tier;
	const frames = wallFrames(tier);
	const bounds = foldBounds(tier, design);
	const walls = frames.map((frame) => carvedWall(frame, design.bay, seed));
	const bays = walls.reduce((sum, { frame, stations }) => {
		return sum + (frame.party ? 0 : stations.length - 1);
	}, 0);
	const clearance = Math.min(...frames.map((frame) => frame.clearance));
	const depth = Math.min(0.8, design.depth * 0.4, clearance * 0.08);
	const voids = carvedVoids(frames, bounds, design, seed);
	const site = { ...foldSite(tier, walls, 400, 200), voids, bounds, design, depth, seed, lod };
	const foot = foldRing(site, { y: bounds.base });
	const podium = buildPodium(site, bounds, design, lod, { top: foot, inset: 0 });
	const { opaque } = site.streams;
	patch(opaque, outline(podium.ground.flat()), [], DOWN, PLINTH);
	let { openings } = podium;
	for (const [i, row] of foot.entries()) openings += carvedFace(site, i, row);
	for (const ring of voids.flatMap((item) => innerFaces(site, item)))
		openings += cutFace(site, ring);
	carvedRoof(site);
	return finishFold(site, bounds, bays, openings);
}

function carvedWall(frame: WallFrame, bay: number, seed: number): FoldWall {
	const bays = frame.party ? 1 : Math.max(1, Math.round(frame.width / bay));
	const pitch = frame.width / bays;
	const stations = flatStations(frame.width, bays, pitch);
	return {
		frame,
		stations,
		pitch,
		glass: glazingStyle(pitch, hashSeed(seed, 'carved', frame.key))
	};
}

type FacePlane = Pick<WallFrame, 'origin' | 'normal'>;

function roofPlane({ height }: FoldBounds, { origin }: WallFrame): FacePlane {
	return { origin: origin.clone().addScaledVector(UP, height), normal: UP };
}

function lies(ring: readonly Vector3[], { origin, normal }: FacePlane): boolean {
	return ring.every((point) => Math.abs(point.clone().sub(origin).dot(normal)) < ON_PLANE);
}

/** Faces of a void inside the body, reversed so that they bound the concrete. */
function innerFaces({ walls, bounds }: CarvedSite, item: CarvedVoid): Vector3[][] {
	const planes = item.walls.map((index): FacePlane => walls[index].frame);
	planes.push(roofPlane(bounds, walls[0].frame));
	return item.solid.faces
		.map((face) => face.map((id) => item.solid.points[id]).reverse())
		.filter((ring) => !planes.some((plane) => lies(ring, plane)));
}

/** Faces of the voids that lie in one plane, with stations along a direction of it. */
function faceStations(ring: readonly Vector3[], origin: Vector3, along: Vector3): SurfacePoint[] {
	return ring.map((point) => ({ point, u: point.clone().sub(origin).dot(along) }));
}

function mouthsIn(
	voids: readonly CarvedVoid[],
	{ origin, normal, along }: FacePlane & Pick<WallFrame, 'along'>
): SurfacePoint[][] {
	return voids.flatMap(({ solid }) =>
		solid.faces
			.map((face) => face.map((id) => solid.points[id]))
			.filter((ring) => lies(ring, { origin, normal }))
			.map((ring) => faceStations(ring, origin, along))
	);
}

/** Writes what the mouths leave of one wall and returns the number of its windows. */
function carvedFace(site: CarvedSite, index: number, foot: readonly SurfacePoint[]): number {
	const { walls, voids, bounds, design, depth, seed, lod } = site;
	const { frame } = walls[index];
	const { height } = bounds;
	const contour = [...foot, wallPoint(frame, frame.width, height), wallPoint(frame, 0, height)];
	const own = voids.filter((item) => item.walls.includes(index));
	const mouths = mouthsIn(own, frame);
	const carved = carveContour(contour, mouths, frame.normal);
	if (frame.party || lod === 2) {
		patch(site.streams.opaque, carved.outer, carved.holes, frame.normal, WALL);
		return 0;
	}
	const rings = mouths.map((ring) => ring.map((station) => chart(station, frame)));
	const windows = wallWindows(walls, index, bounds, design, depth, rings, seed);
	return glazed(site, index, frame, carved, windows, depth);
}

/** Writes one inner face of a void, glazed where it stands upright. */
function cutFace(site: CarvedSite, ring: readonly Vector3[]): number {
	const { walls, bounds, lod } = site;
	const edge = ring[1].clone().sub(ring[0]);
	const normal = edge.cross(ring[2].clone().sub(ring[0])).normalize();
	const along = new Vector3().crossVectors(UP, normal).normalize();
	const origin = ring[0].clone().setY(walls[0].frame.origin.y);
	const outer = faceStations(ring, origin, along);
	if (lod === 2 || Math.abs(normal.y) > ON_PLANE) {
		patch(site.streams.opaque, outer, [], normal, WALL);
		return 0;
	}
	const frame = { ...walls[0].frame, origin, normal, along };
	const windows = cutWindows(
		outer.map((station) => chart(station, frame)),
		bounds
	);
	return glazed(site, 0, frame, { outer, holes: [] }, windows, Math.min(site.depth, 0.3));
}

function chart({ point, u }: SurfacePoint, { origin }: WallFrame): Vector2 {
	return new Vector2(u, point.y - origin.y);
}

function glazed(
	{ streams, walls, floor, datum, lod }: CarvedSite,
	index: number,
	frame: WallFrame,
	{ outer, holes }: ReturnType<typeof carveContour>,
	windows: readonly Vector2[][],
	depth: number
): number {
	const { glass, pitch } = walls[index];
	const grid = { depth, detail: lod, floor, datum, stride: 1, mullion: pitch / 3 };
	const panes = windows.map((rim) => aperturePane(rim, grid));
	const point = facetPoint(frame, 0, frame.width, 0);
	writeAperturePanel(streams, outer, panes, point, { depth, glass, voids: holes }, false);
	return windows.length;
}

/** Closes the body with one level deck around the mouths and the service cores. */
function carvedRoof({ walls, voids, bounds, design, streams }: CarvedSite): void {
	const [{ frame }] = walls;
	const y = bounds.height;
	const plane = { ...roofPlane(bounds, frame), along: frame.along };
	const ring = walls.map(({ frame }) => wallPoint(frame, 0, y));
	const { outer, holes } = carveContour(ring, mouthsIn(voids, plane), UP);
	if (holes.length > 0) throw new RangeError('Brutalist roof voids must open a wall');
	const heights = CORES.slice(0, design.cores);
	roofDeck(streams.opaque, frame, outer, { y, margin: 0.6, heights });
}
