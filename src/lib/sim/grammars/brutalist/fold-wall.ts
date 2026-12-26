/** Samples closed fold courses and joins them into folded concrete bands. */

import { type WallFrame, wallPoint } from './brutalist-frame.ts';
import { ARRIS, WALL } from './brutalist-patch.ts';
import { cornerSlope, mitre } from './brutalist-ring.ts';
import type { BrutalistStreams, SurfacePoint, SurfaceStyle } from './brutalist-writer.ts';
import { foldPane } from './fold-pane.ts';

/** Sheared stations at the wall plane keep this distance in meters from the wall corners. */
const CORNER_MARGIN = 0.05;

/** Metric station inside a wall chart. An opening starts at the marked station. */
export interface FoldStation {
	readonly u: number;
	readonly fold: number;
	readonly opening?: boolean;
	readonly arris?: boolean;
}

/** Fold profile and glazing coordinates of one wall, including the corner stations. */
export interface FoldWall {
	readonly frame: WallFrame;
	readonly stations: readonly FoldStation[];
	readonly pitch: number;
	readonly glass: SurfaceStyle;
	/** Depth in meters at which a full fold would meet the voids around a corner. */
	readonly reach?: number;
}

/** A level course, optionally set back from the wall ring or raised along the parapet. */
export interface FoldCourse {
	readonly y: number;
	readonly inset?: number;
	readonly relief?: (station: FoldStation, wall: FoldWall) => number;
	readonly rise?: (station: FoldStation) => number;
	/** Offset along the wall in meters; stations stay clear of both corners. */
	readonly shear?: (station: FoldStation, wall: FoldWall) => number;
	readonly inner?: boolean;
}

/** Data shared by the body, glazing seats and crown. */
export interface FoldSite {
	readonly walls: readonly FoldWall[];
	readonly streams: BrutalistStreams;
	readonly floor: number;
	readonly datum: number;
	readonly scale: number;
}

/** Corresponding wall station rows sampled at one course elevation. */
export type FoldRing = readonly (readonly SurfacePoint[])[];

/** Samples an inward course with mitred endpoints shared by adjacent charts. */
export function foldRing({ walls, scale }: FoldSite, course: FoldCourse): FoldRing {
	const inset = (course.inset ?? 0) * scale;
	const offset = ({ frame }: FoldWall) => (frame.party && !course.inner ? 0 : inset);
	return walls.map((wall, i) => {
		const { frame, stations } = wall;
		const last = walls[(i + walls.length - 1) % walls.length];
		const next = walls[(i + 1) % walls.length];
		const start = mitre(frame.start, offset(wall), offset(last));
		const end = mitre(frame.end, offset(wall), offset(next));
		const right = frame.width - end.back;
		const room: CornerRoom = {
			left: start.back,
			right,
			leftSlope: cornerSlope(frame.start, last.frame.party),
			rightSlope: cornerSlope(frame.end, next.frame.party)
		};
		return stations.map((station, j) => {
			if (j === 0) return wallPoint(frame, start.back, course.y, start.depth);
			if (j === stations.length - 1) return wallPoint(frame, right, course.y, end.depth);
			const u = start.back + (station.u / frame.width) * (right - start.back);
			if (frame.party) return wallPoint(frame, u, course.y, offset(wall));
			return creased(wall, station, course, { u, inset: offset(wall) }, room);
		});
	});
}

/** Ends of a course, and the stations per meter of depth that each corner takes from it. */
interface CornerRoom {
	readonly left: number;
	readonly right: number;
	readonly leftSlope: number;
	readonly rightSlope: number;
}

/** Applies the relief, rise and lean of a course to one station between two corners. */
function creased(
	wall: FoldWall,
	station: FoldStation,
	{ y, relief, rise, shear }: FoldCourse,
	plumb: { readonly u: number; readonly inset: number },
	{ left, right, leftSlope, rightSlope }: CornerRoom
): SurfacePoint {
	const fold = relief?.(station, wall) ?? 0;
	const depth = plumb.inset + fold;
	const height = y + (rise?.(station) ?? 0);
	const lean = shear?.(station, wall) ?? 0;
	if (!lean) return wallPoint(wall.frame, plumb.u, height, depth);
	const first = Math.min(plumb.u, left + CORNER_MARGIN + Math.max(0, fold) * leftSlope);
	const last = Math.max(plumb.u, right - CORNER_MARGIN - Math.max(0, fold) * rightSlope);
	const u = Math.max(first, Math.min(last, plumb.u + lean));
	return wallPoint(wall.frame, u, height, depth);
}

type Apertures = 'windows' | 'arcade' | 'distant' | undefined;

/** Joins sampled courses, replacing opening cells with a single seated pane per bay. */
export function foldBand(
	site: FoldSite,
	rings: readonly FoldRing[],
	style: SurfaceStyle = WALL,
	apertures?: Apertures
): number {
	let openings = 0;
	for (const [i, wall] of site.walls.entries()) {
		const rows = rings.map((ring) => ring[i]);
		const finish = wall.frame.party ? WALL : style;
		openings += wallBand(site, wall, rows, finish, apertures);
	}
	return openings;
}

function wallBand(
	site: FoldSite,
	wall: FoldWall,
	rows: FoldRing,
	style: SurfaceStyle,
	apertures: Apertures
): number {
	let openings = 0;
	const seated = apertures === 'windows' || apertures === 'arcade';
	for (let i = 0; i < wall.stations.length - 1; i++) {
		const station = wall.stations[i];
		const span = rows.map((row) => [row[i], row[i + 1]] as const);
		if (seated && station.opening && foldPane(site, wall, span, apertures === 'arcade')) {
			openings++;
			continue;
		}
		const finish = foldFinish(wall, station, style, apertures === 'distant');
		for (let j = 1; j < span.length; j++) {
			const [left, right] = span[j - 1];
			const [upperLeft, upperRight] = span[j];
			site.streams.opaque.ruled([left, right, upperRight, upperLeft], finish);
		}
	}
	return openings;
}

function foldFinish(
	wall: FoldWall,
	station: FoldStation,
	style: SurfaceStyle,
	distant: boolean
): SurfaceStyle {
	if (wall.frame.party || style !== WALL) return style;
	if (station.arris) return ARRIS;
	if (distant && station.opening) return { ...WALL, pitch: wall.pitch, key: wall.frame.width };
	return WALL;
}
