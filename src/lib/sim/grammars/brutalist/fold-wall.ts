/** Samples closed fold courses and seats floor-owned glass in their recessed bays. */

import { type WallFrame, wallPoint } from './brutalist-frame.ts';
import { ARRIS, patch, WALL } from './brutalist-patch.ts';
import { mitre } from './brutalist-ring.ts';
import type {
	BrutalistStreams,
	BrutalistWriter,
	SurfacePoint,
	SurfaceStyle
} from './brutalist-writer.ts';
import { archSeat, cavity, glaze, rectangle } from './monolith-reveal.ts';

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
}

/** A level course, optionally set back from the wall ring or raised along the parapet. */
export interface FoldCourse {
	readonly y: number;
	readonly inset?: number;
	readonly relief?: (station: FoldStation, wall: FoldWall) => number;
	readonly rise?: (station: FoldStation) => number;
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
		return stations.map((station, j) => {
			if (j === 0) return wallPoint(frame, start.back, course.y, start.depth);
			if (j === stations.length - 1) return wallPoint(frame, right, course.y, end.depth);
			const detail = frame.party ? 0 : (course.relief?.(station, wall) ?? 0);
			const rise = frame.party ? 0 : (course.rise?.(station) ?? 0);
			const u = start.back + (station.u / frame.width) * (right - start.back);
			return wallPoint(frame, u, course.y + rise, offset(wall) + detail);
		});
	});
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
	for (let i = 0; i < wall.stations.length - 1; i++) {
		const station = wall.stations[i];
		if (station.opening && (apertures === 'windows' || apertures === 'arcade')) {
			foldPane(
				site,
				wall,
				rows.map((row) => [row[i], row[i + 1]] as const),
				apertures === 'arcade'
			);
			openings++;
			continue;
		}
		const finish = foldFinish(wall, station, style, apertures === 'distant');
		for (let j = 1; j < rows.length; j++) {
			const low = rows[j - 1];
			const high = rows[j];
			site.streams.opaque.ruled([low[i], low[i + 1], high[i + 1], high[i]], finish);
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

function foldPane(
	site: FoldSite,
	wall: FoldWall,
	span: readonly (readonly [SurfacePoint, SurfacePoint])[],
	arcade: boolean
): void {
	const { frame, glass } = wall;
	const [lowerLeft, lowerRight] = span[0];
	const [upperLeft] = span[span.length - 1];
	const jamb = Math.min(0.06, (lowerRight.u - lowerLeft.u) * 0.13);
	const sill = Math.min(0.075, (upperLeft.point.y - lowerLeft.point.y) * 0.13);
	const rect = {
		left: lowerLeft.u + jamb,
		right: lowerRight.u - jamb,
		low: lowerLeft.point.y - frame.origin.y + sill,
		high: upperLeft.point.y - frame.origin.y - sill
	};
	const { origin, normal } = frame;
	const inset = ({ point }: SurfacePoint) =>
		(origin.x - point.x) * normal.x + (origin.z - point.z) * normal.z;
	const recess = span.reduce((max, [left, right]) => Math.max(max, inset(left), inset(right)), 0);
	const depth = recess + Math.min(0.28, frame.clearance * 0.065);
	const occlusion = cavity((rect.right - rect.left) * 0.4, depth);
	const rim = arcade
		? archSeat(frame, rect, depth, occlusion)
		: rectangle(frame, rect, depth, occlusion);
	paneReturns(site.streams.opaque, span, rim);
	if (arcade) patch(site.streams.glass, rim, [], frame.normal, glass);
	else glaze({ frame, streams: site.streams, plan: site, lod: 1, glass }, rect, depth, occlusion);
}

function paneReturns(
	opaque: BrutalistWriter,
	span: readonly (readonly [SurfacePoint, SurfacePoint])[],
	rim: readonly SurfacePoint[]
): void {
	const [lowerLeft, lowerRight] = span[0];
	const [upperLeft, upperRight] = span[span.length - 1];
	const seatLeft = rim[rim.length - 1];
	opaque.strip([lowerLeft, lowerRight, rim[1], rim[0]], WALL);
	if (rim.length === 4) opaque.strip([upperRight, upperLeft, seatLeft, rim[2]], WALL);
	else {
		opaque.strip([upperRight, upperLeft, rim[4], rim[3]], WALL);
		opaque.strip([upperRight, rim[3], rim[2]], WALL);
		opaque.strip([upperLeft, seatLeft, rim[4]], WALL);
	}
	jambReturn(
		opaque,
		span.map(([, right]) => right),
		rim[1],
		rim[2]
	);
	jambReturn(opaque, span.map(([left]) => left).reverse(), seatLeft, rim[0]);
}

function jambReturn(
	writer: BrutalistWriter,
	edge: readonly SurfacePoint[],
	start: SurfacePoint,
	end: SurfacePoint
): void {
	const pivot = Math.floor((edge.length - 1) / 2);
	for (let i = 0; i < edge.length - 1; i++)
		writer.strip([edge[i], edge[i + 1], i < pivot ? start : end], WALL);
	writer.strip([edge[pivot], end, start], WALL);
}
