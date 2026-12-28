/** Subtracts convex oblique voids from a monolithic body: `solid = body \ (void 1 ∪ void 2 ∪ …)`. */

import { Vector2 } from 'three/src/math/Vector2.js';
import { Vector3 } from 'three/src/math/Vector3.js';
import { hashSeed } from '../../../seeded-random.ts';
import type { FacadeLod, FacadeMesh } from '../../facade/facade-types.ts';
import { aperturePane } from '../core/aperture-pane.ts';
import { type PanelPoint, writeAperturePanel } from '../core/aperture-panel.ts';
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
import { drumChords } from '../core/drum-chords.ts';
import { type DrumFrame, deckFrame, facetPoint } from '../core/drum-shell.ts';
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
import { carvedFacets, drumVoids } from './carved-drum.ts';
import {
	type CutFace,
	faceStations,
	mouthsIn,
	ON_PLANE,
	roofPlane,
	voidFaces
} from './carved-faces.ts';
import { type CarvedVoid, carvedVoids } from './carved-voids.ts';
import { cutWindows, wallWindows } from './carved-windows.ts';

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

/** Builds the carved body, or a faceted drum, with a flat roof; `cut: 0` leaves it whole. */
export function buildCarved(
	tier: BrutalistTier,
	design: TierDesign,
	lod: FacadeLod,
	drum?: DrumFrame
): FacadeMesh {
	const { seed } = tier;
	const frames = drum ? drumChords(drum, carvedFacets(drum)) : wallFrames(tier);
	const bounds = foldBounds(tier, design);
	const walls = frames.map((frame) => carvedWall(frame, design.bay, seed));
	const bays = walls.reduce((sum, { frame, stations }) => {
		return sum + (frame.party ? 0 : stations.length - 1);
	}, 0);
	const clearance = Math.min(...frames.map((frame) => frame.clearance));
	const depth = Math.min(0.8, design.depth * 0.4, clearance * 0.08);
	const voids = drum
		? drumVoids(drum, frames, bounds, design, seed)
		: carvedVoids(frames, bounds, design, seed);
	const site = { ...foldSite(tier, walls, 400, 200), voids, bounds, design, depth, seed, lod };
	const foot = foldRing(site, { y: bounds.base });
	const podium = buildPodium(site, bounds, design, lod, { top: foot, inset: 0 });
	const { opaque } = site.streams;
	patch(opaque, outline(podium.ground.flat()), [], DOWN, PLINTH);
	let { openings } = podium;
	for (const [i, row] of foot.entries()) openings += carvedFace(site, i, row);
	for (const face of voidFaces(voids, frames, bounds)) openings += cutFace(site, face);
	carvedRoof(site, drum);
	// The facets of a drum count as one wall.
	return finishFold(drum ? { ...site, walls: walls.slice(0, 1) } : site, bounds, bays, openings);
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

/** Writes what the mouths leave of one wall and returns the number of its windows. */
function carvedFace(site: CarvedSite, index: number, foot: readonly SurfacePoint[]): number {
	const { walls, voids, bounds, design, depth, seed, lod } = site;
	const { frame } = walls[index];
	const { height } = bounds;
	const contour = [...foot, wallPoint(frame, frame.width, height), wallPoint(frame, 0, height)];
	const own = voids.filter((item) => item.walls.includes(index));
	const mouths = mouthsIn(own, frame);
	const parts = carveContour(contour, mouths, frame.normal);
	if (frame.party || lod === 2) {
		for (const { outer, holes } of parts)
			patch(site.streams.opaque, outer, holes, frame.normal, WALL);
		return 0;
	}
	const rings = mouths.map((ring) => ring.map((station) => chart(station, frame)));
	const windows = wallWindows(walls, index, bounds, design, depth, rings, seed);
	const point = facetPoint(frame, 0, frame.width, 0);
	for (const part of parts) {
		const levels = part.outer.map((station) => chart(station, frame).y);
		const own = windows.filter(([{ y }]) => y > Math.min(...levels) && y < Math.max(...levels));
		glazed(site, index, part, own, { point, depth });
	}
	return windows.length;
}

/** Writes one inner face of a void, glazed where it stands upright. */
function cutFace(site: CarvedSite, { ring, shade }: CutFace): number {
	const { walls, bounds, lod } = site;
	const edge = ring[1].clone().sub(ring[0]);
	const normal = edge.cross(ring[2].clone().sub(ring[0])).normalize();
	const along = new Vector3().crossVectors(UP, normal).normalize();
	const origin = ring[0].clone().setY(walls[0].frame.origin.y);
	const outer = faceStations(ring, origin, along, shade);
	if (lod === 2 || Math.abs(normal.y) > ON_PLANE) {
		patch(site.streams.opaque, outer, [], normal, WALL);
		return 0;
	}
	const frame = { ...walls[0].frame, origin, normal, along };
	const windows = cutWindows(
		outer.map((station) => chart(station, frame)),
		bounds
	);
	const point: PanelPoint = ({ x, y }, depth) => {
		const station = wallPoint(frame, x, y, depth);
		return { ...station, ao: shade(station.point) };
	};
	glazed(site, 0, { outer, holes: [] }, windows, { point, depth: Math.min(site.depth, 0.3) });
	return windows.length;
}

function chart({ point, u }: SurfacePoint, { origin }: WallFrame): Vector2 {
	return new Vector2(u, point.y - origin.y);
}

function glazed(
	{ streams, walls, floor, datum, lod }: CarvedSite,
	index: number,
	{ outer, holes }: ReturnType<typeof carveContour>[number],
	windows: readonly Vector2[][],
	{ point, depth }: { readonly point: PanelPoint; readonly depth: number }
): void {
	const { glass, pitch } = walls[index];
	const grid = { depth, detail: lod, floor, datum, stride: 1, mullion: pitch / 3 };
	const panes = windows.map((rim) => aperturePane(rim, grid));
	writeAperturePanel(streams, outer, panes, point, { depth, glass, voids: holes }, false);
}

/** Closes the body with one level deck around the mouths and the service cores. */
function carvedRoof({ walls, voids, bounds, design, streams }: CarvedSite, drum?: DrumFrame): void {
	const [{ frame }] = walls;
	const y = bounds.height;
	const plane = { ...roofPlane(bounds, frame), along: frame.along };
	const ring = walls.map(({ frame }) => wallPoint(frame, 0, y));
	const [{ outer, holes }] = carveContour(ring, mouthsIn(voids, plane), UP);
	if (holes.length > 0) throw new RangeError('Brutalist roof voids must open a wall');
	const heights = CORES.slice(0, design.cores);
	const deck = drum ? drumDeck(drum, walls, voids) : frame;
	roofDeck(streams.opaque, deck, outer, { y, margin: drum ? 0 : 0.6, heights });
}

/** Service area of a drum, turned away from the void that opens its roof. */
function drumDeck(drum: DrumFrame, walls: readonly FoldWall[], voids: readonly CarvedVoid[]) {
	const [open] = voids;
	const middle = open?.walls[Math.floor(open.walls.length / 2)] ?? 0;
	const { frame } = walls[(middle + walls.length / 2) % walls.length];
	const { along, normal, clearance } = frame;
	return deckFrame({ ...drum, along, normal }, clearance * 0.6);
}
