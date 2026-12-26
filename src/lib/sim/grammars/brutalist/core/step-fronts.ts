/** Writes the merged fronts of a stepped wall and seats one floor-owned window per open bay. */

import { Vector2 } from 'three/src/math/Vector2.js';
import type { FacadeLod } from '../../facade/facade-types.ts';
import { setbackFrame } from '../brutalist-frame.ts';
import { WALL } from '../brutalist-patch.ts';
import { voidSpan } from '../brutalist-ring.ts';
import type { SurfacePoint } from '../brutalist-writer.ts';
import { facetPoint } from '../drum-shell.ts';
import type { FoldSite } from '../fold-wall.ts';
import { aperturePane, writeAperturePanel } from './aperture-panel.ts';
import { type StepRow, stepPoint } from './step-chart.ts';
import type { StepCell } from './step-lattice.ts';
import { type StepMap, type StepRectangle, stepRectangles } from './step-map.ts';

/** Sill and lintel of a window as shares of its storey, and its narrowest clear width in meters. */
const SILL = 0.24;
const LINTEL = 0.12;
const MIN_WINDOW = 0.5;

/** Everything the faces of one stepped shell share. */
export interface StepSite {
	readonly map: StepMap;
	/** Clear width of the window in a cell as a share of its bay, zero for a blind one. */
	readonly opening: (cell: StepCell) => number;
	readonly site: FoldSite;
	readonly lod: FacadeLod;
	/** Steps of the base, every row and the crown. */
	readonly courses: readonly StepRow[];
	/** Depth of the glass behind its front in meters. */
	readonly depth: number;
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

function share({ map, storeys, opening }: StepSite, index: number, bay: number, row: number) {
	const wall = map.walls[index];
	return opening({ ring: wall.first + bay, wall, bay, row: storeys[row] });
}

function frontWindows(build: StepSite, index: number, area: StepRectangle): Vector2[][] {
	const { map, depth } = build;
	const { walls, levels, unit, rows } = map;
	const { first, pitch } = walls[index];
	const step = rows[area.row][first + area.bay];
	const frames = walls.map(({ frame }) => frame);
	const [start, end] = voidSpan(frames, index, step * unit + depth);
	const windows: Vector2[][] = [];
	for (let i = 0; i < area.bays * area.rows; i++) {
		const bay = area.bay + (i % area.bays);
		const row = area.row + Math.floor(i / area.bays);
		const half = (share(build, index, bay, row) * pitch) / 2;
		const left = Math.max(start, (bay + 0.5) * pitch - half);
		const right = Math.min(end, (bay + 0.5) * pitch + half);
		if (right - left < MIN_WINDOW) continue;
		const rise = levels[row + 1] - levels[row];
		const low = levels[row] + rise * SILL;
		const high = levels[row + 1] - rise * LINTEL;
		windows.push([
			new Vector2(left, low),
			new Vector2(right, low),
			new Vector2(right, high),
			new Vector2(left, high)
		]);
	}
	return windows;
}

function writeFront(
	{ map, site, lod, depth }: StepSite,
	index: number,
	area: StepRectangle,
	windows: readonly Vector2[][],
	shaded: boolean
): void {
	const { frame, first, pitch } = map.walls[index];
	const step = map.rows[area.row][first + area.bay];
	const grid = { depth, detail: lod, floor: site.floor, datum: site.datum, stride: 1 };
	const panes = windows.map((rim) => aperturePane(rim, { ...grid, mullion: pitch / 2 }));
	const point = facetPoint(setbackFrame(frame, step * map.unit), 0, frame.width, 0);
	const front = shaded ? { ...WALL, pitch, key: frame.width } : WALL;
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
