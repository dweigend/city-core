/** Plans one aperture: its hood, chamfer and funnel, and the slabs and bars that divide its glass. */

import { ShapeUtils } from 'three/src/extras/ShapeUtils.js';
import type { Vector2 } from 'three/src/math/Vector2.js';
import { signedArea } from '../../facade/convex-cell.ts';
import { MaterialRole } from '../../facade/facade-types.ts';
import { bevelSeat, type HoodCrest, hoodCrest, splaySeat } from './bevel-seat.ts';
import { chartEdgeCuts } from './brutalist-frame.ts';
import { WALL } from './brutalist-patch.ts';
import type { SurfaceStyle } from './brutalist-writer.ts';
import { cutTiles, type GridLine, gridBars, slabRows, transomRows } from './glazing-grid.ts';
import { paneTriangles } from './panel-triangles.ts';

const METAL = { role: MaterialRole.metal };
const SLAB = { role: MaterialRole.spandrel };
const GLAZING_ROLES = [{ role: MaterialRole.glass }, METAL] as const;
/** Width in meters of a mullion, and of the finer bars of a lattice. */
const MULLION = 0.065;
const LATTICE_BAR = 0.045;

interface PaneTile {
	readonly ring: Vector2[];
	readonly style: SurfaceStyle;
	/** Triangles of a tile that may be concave; a fan when omitted. */
	readonly triangles?: number[][];
}

/** One hole and its corresponding reveal and glass topology. */
export interface AperturePane {
	readonly rim: Vector2[];
	/** Crest of a convex hood around the opening; the reveal then starts there. */
	readonly hood?: HoodCrest;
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
	/** Crosses finer mullions with transoms. */
	readonly lattice?: boolean;
	/** Closes the aperture with a concrete back instead of glass. */
	readonly blind?: boolean;
	/** Chamfers rims that are not star-shaped by an even inset instead of leaving them sharp. */
	readonly mitred?: boolean;
	/** Narrows the reveal toward the glass like a funnel, [0, 1.5]; straight when omitted. */
	readonly splay?: number;
	/** Rise in meters of a convex hood in front of the panel; none when omitted. */
	readonly hood?: number;
}

/** Bars that divide the glass between its slab bands. */
interface GlazingBars {
	readonly pitch: number | null;
	readonly width: number;
	readonly transoms: readonly GridLine[];
}

/** Plans the glass and opaque slab edges before committing to a mesh budget. */
export function aperturePane(rim: Vector2[], grid: GlazingGrid): AperturePane {
	const { depth, detail, blind = false, splay = 0 } = grid;
	const hood = grid.hood ? hoodCrest(rim, grid.hood) : undefined;
	const mouth = hood?.ring ?? rim;
	const seat = detail === 0 ? bevelSeat(mouth, bevelDepth(depth), grid.mitred ?? false) : mouth;
	const back = splaySeat(seat, depth, splay);
	const pane = { rim, hood, seat, back, bevel: seat !== mouth };
	const lattice = detail === 0 && !blind && (grid.lattice ?? false);
	const faces = lattice && isConvex(back) ? [back] : paneTriangles(back);
	if (detail === 2 || blind) {
		const tiles = faces.map((ring) => ({ ring, style: blind ? WALL : GLAZING_ROLES[0] }));
		return { ...pane, tiles, cuts: back.map(() => []) };
	}
	return { ...pane, ...glazedTiles(back, faces, grid, lattice) };
}

/** Divides the glass by slab bands, mullions and transoms, and its rim at the same stations. */
function glazedTiles(
	back: Vector2[],
	faces: Vector2[][],
	{ detail, floor, datum, stride, mullion = 1.65 }: GlazingGrid,
	lattice: boolean
): Pick<AperturePane, 'tiles' | 'cuts'> {
	const rows = slabRows(back, paneTriangles(back), datum, floor);
	const storeys = detail === 1 ? storeyTiles(back, rows) : null;
	const pitch = detail === 0 && Number.isFinite(mullion) ? mullion * stride : null;
	const width = lattice ? LATTICE_BAR : MULLION;
	const transoms = lattice ? transomRows(back, rows, datum, floor, width) : [];
	const { tiles, columns } = storeys
		? { tiles: storeys, columns: [] }
		: divideFaces(faces, rows, { pitch, width, transoms });
	const lines = [...rows, ...transoms].sort((a, b) => a.at - b.at);
	const cuts = back.map((start, i) =>
		chartEdgeCuts(start, back[(i + 1) % back.length], lines, columns)
	);
	return { tiles, cuts };
}

/** Depth in meters of the chamfer around an aperture. */
export function bevelDepth(depth: number): number {
	return Math.min(0.075, depth * 0.24);
}

function divideFaces(
	faces: Vector2[][],
	rows: GridLine[],
	{ pitch, width, transoms }: GlazingBars
): { readonly tiles: PaneTile[]; readonly columns: readonly GridLine[] } {
	const courses = faces.flatMap((face) => cutTiles(face, 'y', rows));
	// Avoid thin triangles where a mullion would nearly coincide with a slab cut.
	const stations = courses.flatMap(({ ring }) => ring);
	const columns = pitch === null ? [] : gridBars(stations, 'x', 0, pitch, width);
	const tiles = courses.flatMap(({ ring, solid }) =>
		cutTiles(ring, 'x', columns).flatMap(({ ring, solid: mullion }): PaneTile[] => {
			if (solid) return [{ ring, style: SLAB }];
			return cutTiles(ring, 'y', transoms).map(({ ring, solid: transom }) => ({
				ring,
				style: GLAZING_ROLES[Number(mullion || transom)]
			}));
		})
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

/** Whether every corner of a counterclockwise ring turns left. */
function isConvex(ring: readonly Vector2[]): boolean {
	return ring.every((point, i) => {
		const corner = [point, ring[(i + 1) % ring.length], ring[(i + 2) % ring.length]];
		return signedArea(corner) > 1e-6;
	});
}
