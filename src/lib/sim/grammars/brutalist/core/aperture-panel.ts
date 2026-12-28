/** Seats a perforated concrete panel against its recessed, floor-aligned glazing. */

import { ShapeUtils } from 'three/src/extras/ShapeUtils.js';
import type { Vector2 } from 'three/src/math/Vector2.js';
import type { Vector3 } from 'three/src/math/Vector3.js';
import { MaterialRole } from '../../facade/facade-types.ts';
import { bevelSeat, splaySeat } from './bevel-seat.ts';
import { chartEdgeCuts, type SurfacePoint } from './brutalist-frame.ts';
import { ARRIS, patch, WALL } from './brutalist-patch.ts';
import type { BrutalistStreams, BrutalistWriter, SurfaceStyle } from './brutalist-writer.ts';
import { cutTiles, type GridLine, mullionColumns, slabRows } from './glazing-grid.ts';
import { apertureCavity, rimDistance } from './glazing-seat.ts';
import { paneTriangles } from './panel-triangles.ts';

const METAL = { role: MaterialRole.metal };
const SLAB = { role: MaterialRole.spandrel };
const GLAZING_ROLES = [{ role: MaterialRole.glass }, METAL] as const;
const QUAD = [
	[0, 1, 2],
	[0, 2, 3]
] as const;

/** Metric chart projection at the front or glass setback in meters. */
export type PanelPoint = (point: Vector2, depth: number) => SurfacePoint;

interface PaneTile {
	readonly ring: Vector2[];
	readonly style: SurfaceStyle;
	/** Triangles of a tile that may be concave; a fan when omitted. */
	readonly triangles?: number[][];
}

/** One hole and its corresponding reveal and glass topology. */
export interface AperturePane {
	readonly rim: Vector2[];
	/** Ring behind the chamfer, where the reveal starts. */
	readonly seat: Vector2[];
	/** Ring of the glass, smaller than the seat where the reveal is splayed. */
	readonly back: Vector2[];
	readonly bevel: boolean;
	readonly tiles: PaneTile[];
	readonly cuts: Vector2[][];
}

/** Seat of one aperture and the storey and mullion grid of its glass, in meters. */
interface GlazingGrid {
	readonly depth: number;
	/** 0 cuts chamfers, slabs and mullions, 1 slabs only, 2 a plain pane. */
	readonly detail: number;
	readonly floor: number;
	readonly datum: number;
	/** Mullion bays per vertical cut. Slab bands always follow every storey. */
	readonly stride: number;
	/** Mullion spacing, 1.65 unless a facade aligns it to its bays; `Infinity` omits mullions. */
	readonly mullion?: number;
	/** Closes the aperture with a concrete back instead of glass. */
	readonly blind?: boolean;
	/** Chamfers rims that are not star-shaped by an even inset instead of leaving them sharp. */
	readonly mitred?: boolean;
	/** Narrows the reveal toward the glass like a funnel, [0, 1]; straight when omitted. */
	readonly splay?: number;
}

/** Shared depth and materials of the apertures in one panel. */
interface PanelFinish {
	readonly depth: number;
	readonly glass: SurfaceStyle;
	/** Front face; plain concrete keeps the distant shader from drawing bays over the apertures. */
	readonly front?: SurfaceStyle;
	/** Further holes in the front, which the caller closes. */
	readonly voids?: readonly (readonly SurfacePoint[])[];
}

/** Plans the glass and opaque slab edges before committing to a mesh budget. */
export function aperturePane(rim: Vector2[], grid: GlazingGrid): AperturePane {
	const { depth, detail, floor, datum, stride, mullion = 1.65, blind = false, splay = 0 } = grid;
	const arris = bevelDepth(depth);
	const seat = detail === 0 ? bevelSeat(rim, arris, grid.mitred ?? false) : rim;
	const back = splaySeat(seat, depth, splay);
	const pane = { rim, seat, back, bevel: seat !== rim };
	const faces = paneTriangles(back);
	if (detail === 2 || blind) {
		const tiles = faces.map((ring) => ({ ring, style: blind ? WALL : GLAZING_ROLES[0] }));
		return { ...pane, tiles, cuts: back.map(() => []) };
	}
	const rows = slabRows(back, faces, datum, floor);
	const storeys = detail === 1 ? storeyTiles(back, rows) : null;
	const pitch = detail === 0 && Number.isFinite(mullion) ? mullion * stride : null;
	const { tiles, columns } = storeys
		? { tiles: storeys, columns: [] }
		: divideFaces(faces, rows, pitch);
	const cuts = back.map((start, i) =>
		chartEdgeCuts(start, back[(i + 1) % back.length], rows, columns)
	);
	return { ...pane, tiles, cuts };
}

function bevelDepth(depth: number): number {
	return Math.min(0.075, depth * 0.24);
}

function divideFaces(faces: Vector2[][], rows: GridLine[], pitch: number | null) {
	const courses = faces.flatMap((face) => cutTiles(face, 'y', rows));
	// Avoid thin triangles where a mullion would nearly coincide with a slab cut.
	const columns =
		pitch === null
			? []
			: mullionColumns(
					courses.flatMap(({ ring }) => ring),
					0,
					pitch,
					0.065
				);
	const tiles = courses.flatMap(({ ring, solid }) =>
		cutTiles(ring, 'x', columns).map(({ ring, solid: mullion }) => ({
			ring,
			style: solid ? SLAB : GLAZING_ROLES[Number(mullion)]
		}))
	);
	return { tiles, columns };
}

/**
 * Slices a whole pane into one tile per storey and slab band, which spares the seams between its
 * triangles. Returns null for a rim that rises more than once or holds aligned corners.
 */
function storeyTiles(pane: Vector2[], rows: readonly GridLine[]): PaneTile[] | null {
	const climbs = pane
		.map(({ y }, i) => Math.sign(pane[(i + 1) % pane.length].y - y))
		.filter((climb) => climb !== 0);
	const turns = climbs.filter((climb, i) => climb !== climbs[(i + 1) % climbs.length]);
	if (turns.length !== 2) return null;
	const tiles = cutTiles(pane, 'y', rows).map(({ ring, solid }) => ({
		ring,
		style: solid ? SLAB : GLAZING_ROLES[0],
		triangles: ShapeUtils.triangulateShape(ring, [])
	}));
	return tiles.every(({ ring, triangles }) => triangles.length === ring.length - 2) ? tiles : null;
}

/** Writes one facade facet with the pane boundaries shared by glass and concrete. */
export function writeAperturePanel(
	streams: BrutalistStreams,
	outer: SurfacePoint[],
	panes: readonly AperturePane[],
	point: PanelPoint,
	{ depth, glass, front = WALL, voids = [] }: PanelFinish,
	distant: boolean
): void {
	const normal = revealNormal(outer[0], outer[1], outer[outer.length - 1]);
	const holes = panes.map(({ rim }) => rim.map((station) => point(station, 0)));
	patch(streams.opaque, outer, [...holes, ...voids], normal, front, 0.000002);
	for (const [i, pane] of panes.entries()) {
		const seated = shaded(point, rimDistance(holes[i]));
		writeReveal(streams.opaque, holes[i], pane, seated, depth);
		for (const { ring, style, triangles = fan(ring.length) } of pane.tiles) {
			const back = ring.map((station) => seated(station, depth));
			const target = style.role === MaterialRole.glass && !distant ? streams.glass : streams.opaque;
			target.face(back, triangles, normal, target === streams.glass ? glass : style);
		}
	}
}

/** Darkens a reveal with its depth in meters, the sooner the narrower its rim. */
function shaded(point: PanelPoint, distance: number): PanelPoint {
	return (station, depth) => ({ ...point(station, depth), ao: apertureCavity(distance, depth) });
}

function writeReveal(
	opaque: BrutalistWriter,
	front: SurfacePoint[],
	{ seat, back: ring, cuts, bevel }: AperturePane,
	point: PanelPoint,
	depth: number
): void {
	const arris = bevelDepth(depth);
	const throat = bevel ? seat.map((station) => point(station, arris)) : front;
	const back = ring.map((station) => point(station, depth));
	for (const [i, from] of throat.entries()) {
		const j = (i + 1) % throat.length;
		if (bevel) opaque.strip([front[i], front[j], throat[j], from], ARRIS);
		const edge = cuts[i].map((station) => point(station, depth)).reverse();
		const boundary = [from, throat[j], back[j], ...edge, back[i]];
		opaque.face(boundary, fan(boundary.length), revealNormal(from, throat[j], back[i]), WALL);
	}
}

function revealNormal(from: SurfacePoint, next: SurfacePoint, back: SurfacePoint): Vector3 {
	return next.point.clone().sub(from.point).cross(back.point.clone().sub(from.point)).normalize();
}

function fan(length: number): readonly (readonly number[])[] {
	if (length === 4) return QUAD;
	return Array.from({ length: length - 2 }, (_, i) => [0, i + 1, i + 2]);
}
