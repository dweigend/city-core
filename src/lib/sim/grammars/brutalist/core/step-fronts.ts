/** Writes the merged fronts of a stepped wall and seats one floor-owned window per open bay. */

import { Vector2 } from 'three/src/math/Vector2.js';
import type { FacadeLod } from '../../facade/facade-types.ts';
import { aperturePane, type PanelPoint, writeAperturePanel } from './aperture-panel.ts';
import { type ChartRect, type SurfacePoint, setbackFrame } from './brutalist-frame.ts';
import { patch, WALL } from './brutalist-patch.ts';
import { voidSpan } from './brutalist-ring.ts';
import { outline } from './brutalist-writer.ts';
import { facetPoint } from './drum-shell.ts';
import type { FoldSite } from './fold-site.ts';
import { partyEdge, runningOffset, type StepRow, stepPoint } from './step-chart.ts';
import { isBeat, type StepCell } from './step-lattice.ts';
import { type StepMap, type StepRectangle, stepRectangles } from './step-map.ts';

/** Sill and lintel of a window as shares of its storey, and its narrowest clear width in meters. */
const SILL = 0.24;
const LINTEL = 0.12;
const MIN_WINDOW = 0.5;
/** Width of the concrete fin between two slots of one window in meters. */
const FIN = 0.2;

/** Seat of the windows of one wall behind their front. */
export interface StepSeat {
	/** Depth of the glass in meters. */
	readonly depth: number;
	/** Offset of the reveals along the wall per meter of depth; by default they stand square. */
	readonly lean?: number;
	/** Slots between fins in one window, by default one. */
	readonly slots?: number;
}

/** Everything the faces of one stepped shell share. */
export interface StepSite {
	readonly map: StepMap;
	/** Clear width of the window in a cell as a share of its bay, zero for a blind one. */
	readonly opening: (cell: StepCell) => number;
	readonly site: FoldSite;
	readonly lod: FacadeLod;
	/** Steps of the base, every row and the crown. */
	readonly courses: readonly StepRow[];
	/** Window seat of every wall. */
	readonly seats: readonly StepSeat[];
	/** Every how many bays keep their window, 1 for all. */
	readonly stride: number;
	/** Storey of the full map that each row starts with. */
	readonly storeys: readonly number[];
}

/** Covers one free wall with merged rectangles and returns the number of its windows. */
export function stepFronts(build: StepSite, index: number): number {
	const { map, lod } = build;
	const wall = map.walls[index];
	const step = (bay: number, row: number) => map.rows[row][wall.first + bay];
	const open = (bay: number, row: number) => share(build, index, bay, row) > 0;
	// Distant bays carry shaded windows instead of cut ones, so blind bays need their own face.
	const kind = (bay: number, row: number) =>
		2 * step(bay, row) + Number(lod === 2 && open(bay, row));
	let openings = 0;
	for (const area of stepRectangles(wall.bays, map.rows.length, kind)) {
		const windows = lod === 2 ? [] : frontWindows(build, index, area);
		const shaded = kind(area.bay, area.row) % 2 === 1;
		writeFront(build, index, area, windows, shaded);
		openings += windows.length;
	}
	return openings;
}

function share(build: StepSite, index: number, bay: number, row: number): number {
	const { map, storeys, opening, stride } = build;
	const wall = map.walls[index];
	if (map.drum ? !isBeat(wall.first, map.count, stride) : bay % stride) return 0;
	return opening({ ring: wall.first + bay, wall, bay, row: storeys[row] });
}

function frontWindows(build: StepSite, index: number, area: StepRectangle): Vector2[][] {
	const { map, seats } = build;
	const { walls, levels, unit, rows } = map;
	const { first, pitch } = walls[index];
	const { depth, lean = 0, slots = 1 } = seats[index];
	const step = rows[area.row][first + area.bay];
	const frames = walls.map(({ frame }) => frame);
	const [start, end] = voidSpan(frames, index, step * unit + depth);
	const shift = lean * depth;
	const windows: Vector2[][] = [];
	for (let i = 0; i < area.bays * area.rows; i++) {
		const bay = area.bay + (i % area.bays);
		const row = area.row + Math.floor(i / area.bays);
		const half = (share(build, index, bay, row) * pitch) / 2;
		// Front and glass of a leaning reveal both keep clear of the corners.
		const left = Math.max(start - Math.min(0, shift), (bay + 0.5) * pitch - half);
		const right = Math.min(end - Math.max(0, shift), (bay + 0.5) * pitch + half);
		const rise = levels[row + 1] - levels[row];
		const low = levels[row] + rise * SILL;
		const high = levels[row + 1] - rise * LINTEL;
		windows.push(...slotRings({ left, right, low, high }, slots));
	}
	return windows;
}

/** Divides a window into equal slots, fewer where they would become too narrow. */
function slotRings({ left, right, low, high }: ChartRect, wished: number): Vector2[][] {
	if (right - left < MIN_WINDOW) return [];
	const count = Math.min(wished, Math.floor((right - left + FIN) / (MIN_WINDOW + FIN)));
	const pitch = (right - left + FIN) / count;
	return Array.from({ length: count }, (_, i) => {
		const from = left + i * pitch;
		const to = from + pitch - FIN;
		return [
			new Vector2(from, low),
			new Vector2(to, low),
			new Vector2(to, high),
			new Vector2(from, high)
		];
	});
}

function writeFront(
	{ map, site, lod, seats }: StepSite,
	index: number,
	area: StepRectangle,
	windows: readonly Vector2[][],
	shaded: boolean
): void {
	const { frame, first, pitch } = map.walls[index];
	const { depth, lean = 0, slots = 1 } = seats[index];
	const step = map.rows[area.row][first + area.bay];
	const mullion = slots > 1 ? Infinity : pitch / 2;
	const grid = { depth, detail: lod, floor: site.floor, datum: site.datum, stride: 1 };
	const panes = windows.map((rim) => aperturePane(rim, { ...grid, mullion }));
	const square = facetPoint(setbackFrame(frame, step * map.unit), 0, frame.width, 0);
	const offset = runningOffset(map, index);
	const point: PanelPoint = ({ x, y }, inward) => {
		const seat = square(new Vector2(x + lean * inward, y), inward);
		return offset ? { ...seat, u: seat.u + offset } : seat;
	};
	const width = map.drum ? (map.count + 2) * pitch : frame.width;
	const front = shaded ? { ...WALL, pitch, key: width } : WALL;
	const finish = { depth, glass: site.walls[index].glass, front };
	const outer = border(map, index, area, step);
	writeAperturePanel(site.streams, outer, panes, point, finish, lod === 2);
}

/** Outline of a rectangle through every bay and storey station, which its neighbors share. */
function border(map: StepMap, index: number, area: StepRectangle, step: number): SurfacePoint[] {
	const right = area.bay + area.bays;
	const top = area.row + area.rows;
	const at = (station: number, line: number) =>
		stepPoint(map, index, station, step, map.levels[line]);
	const across = Array.from({ length: area.bays }, (_, i) => i);
	const up = Array.from({ length: area.rows }, (_, i) => i);
	return [
		...across.map((i) => at(area.bay + i, area.row)),
		...up.map((i) => at(right, area.row + i)),
		...across.map((i) => at(right - i, top)),
		...up.map((i) => at(area.bay, top - i))
	];
}

/** Fills a party wall in one plane; its outline follows the steps of both neighbors. */
export function partyFace({ map, site, courses }: StepSite, index: number): number {
	const { frame } = map.walls[index];
	const last = map.rows.length;
	const edges = map.rows.map((steps, row) => {
		const bottom = partyEdge(map, index, steps, row ? steps : courses[0], map.levels[row]);
		const top = row + 1 === last ? courses[last + 1] : steps;
		return { bottom, top: partyEdge(map, index, steps, top, map.levels[row + 1]) };
	});
	const right = edges.flatMap(({ bottom, top }, row) => [
		...(row ? bottom.slice(-1) : bottom),
		...(row + 1 === last ? top.toReversed() : top.slice(-1))
	]);
	const left = edges.flatMap(({ bottom, top }, row) => [
		...(row ? bottom.slice(0, 1) : []),
		...(row + 1 === last ? [] : top.slice(0, 1))
	]);
	const outer = outline([...right, ...left.toReversed()]);
	patch(site.streams.opaque, outer, [], frame.normal, WALL);
	return 0;
}
