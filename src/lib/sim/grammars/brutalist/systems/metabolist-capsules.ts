/** Hangs free capsules in front of a recessed shaft and joins them by bridges. */

import { Vector2 } from 'three/src/math/Vector2.js';
import { aperturePane } from '../core/aperture-pane.ts';
import { type PanelPoint, writeAperturePanel } from '../core/aperture-panel.ts';
import { wallPoint } from '../core/brutalist-frame.ts';
import { cornerSlope, voidSpan } from '../core/brutalist-ring.ts';
import { type BlockFace, castBlock, EMBED } from '../core/cast-block.ts';
import { runningOffset } from '../core/step-chart.ts';
import type { StepSite } from '../core/step-fronts.ts';
import type { StepCell } from '../core/step-lattice.ts';

/** Clear gap in meters below and above a capsule, and beside it as a share of its bay. */
const GAP = 0.17;
const SIDE_GAP = 0.05;
/** Depth of the glass and width of the frame around it in meters. */
const REVEAL = 0.4;
const FRAME = 0.34;
/** Share of the shorter window side that every clipped corner takes. */
const CLIP = 0.24;
/** Front and back of a bridge as shares of the depth in front of the shaft. */
const BRIDGE = { near: 0.24, far: 0.66 } as const;
/** Elevation of the underside and height of a bridge as shares of its storey. */
const BRIDGE_LOW = 0.3;
const BRIDGE_RISE = 0.4;
/** Smallest cosine of the turn between two chords of a drum that a straight bridge spans. */
const MIN_COSINE = 0.8;

/** Rectangle of one block in the chart of its wall in meters. */
interface BlockRect {
	readonly left: number;
	readonly right: number;
	readonly low: number;
	readonly high: number;
}

/** Whether a cell has room for a capsule between its neighbors, the corners and party planes. */
export function holdsCapsule({ map }: Pick<StepSite, 'map'>, { ring, wall, bay }: StepCell) {
	if (map.limits[ring] < 1) return false;
	// The sides of a capsule follow the radii of a drum.
	if (map.drum) return true;
	const { frame, pitch } = wall;
	const index = map.walls.indexOf(wall);
	const frames = map.walls.map((item) => item.frame);
	const [first, last] = voidSpan(frames, index, map.unit + EMBED);
	const gap = pitch * SIDE_GAP;
	return bay * pitch + gap >= first && Math.min((bay + 1) * pitch, frame.width) - gap <= last;
}

/** Writes every capsule and the bridges over single shaft bays; returns the number of windows. */
export function hangCapsules(build: StepSite, isCapsule: (cell: StepCell) => boolean): number {
	const { map } = build;
	const cells = map.walls.flatMap((wall) =>
		Array.from({ length: wall.bays * map.rows.length }, (_, i): StepCell => {
			const bay = i % wall.bays;
			return { ring: wall.first + bay, wall, bay, row: Math.floor(i / wall.bays) };
		})
	);
	const hung = new Set(cells.filter(isCapsule).map(({ ring, row }) => row * map.count + ring));
	for (const cell of cells) {
		const at = cell.row * map.count + cell.ring;
		if (hung.has(at)) capsule(build, cell);
		else if (spansGap(build, cell, hung)) bridge(build, cell);
	}
	return hung.size;
}

/** Whether both neighbors on the same wall or drum carry capsules, with a shaft bay between them. */
function spansGap({ map }: StepSite, { ring, wall, bay, row }: StepCell, hung: Set<number>) {
	if (map.rows[row][ring] < 1) return false;
	if (!map.drum && (bay === 0 || bay === wall.bays - 1)) return false;
	if (map.drum && wall.frame.start.cos < MIN_COSINE) return false;
	const beside = [ring + map.count - 1, ring + 1].map((other) => other % map.count);
	return beside.every((other) => hung.has(row * map.count + other));
}

function capsule(build: StepSite, cell: StepCell): void {
	const { map, site, lod } = build;
	const { wall, bay, row, ring } = cell;
	const { pitch } = wall;
	const rect = {
		left: (bay + SIDE_GAP) * pitch,
		right: (bay + 1 - SIDE_GAP) * pitch,
		low: map.levels[row] + GAP,
		high: map.levels[row + 1] - GAP
	};
	const front = blockFace(build, cell, rect, 0);
	const back = blockFace(build, cell, rect, map.rows[row][ring] * map.unit + EMBED);
	castBlock(site.streams.opaque, front, back, true);
	const index = map.walls.indexOf(wall);
	const offset = runningOffset(map, index);
	const point: PanelPoint = ({ x, y }, depth) => {
		const station = wallPoint(wall.frame, x, y, depth);
		return { ...station, u: station.u + offset };
	};
	const { floor, datum } = site;
	const grid = { depth: REVEAL, detail: lod, floor, datum, stride: 1, mullion: Infinity };
	const pane = aperturePane(porthole(rect), grid);
	const finish = { depth: REVEAL, glass: site.walls[index].glass };
	writeAperturePanel(site.streams, [...front], [pane], point, finish, false);
}

/** Runs a closed gallery at half depth through the sides of both neighboring capsules. */
function bridge(build: StepSite, cell: StepCell): void {
	const { map, site } = build;
	const { wall, bay, row, ring } = cell;
	const { pitch } = wall;
	const reach = pitch * SIDE_GAP + EMBED;
	const rise = map.levels[row + 1] - map.levels[row];
	const low = map.levels[row] + rise * BRIDGE_LOW;
	const rect = {
		left: bay * pitch - reach,
		right: (bay + 1) * pitch + reach,
		low,
		high: low + rise * BRIDGE_RISE
	};
	const depth = map.rows[row][ring] * map.unit;
	const [near, far] = [BRIDGE.near, BRIDGE.far].map((share) =>
		blockFace(build, cell, rect, depth * share)
	);
	castBlock(site.streams.opaque, near, far);
}

function blockFace(
	{ map }: StepSite,
	{ wall }: StepCell,
	{ left, right, low, high }: BlockRect,
	depth: number
): BlockFace {
	const { frame } = wall;
	const taper = map.drum ? depth * cornerSlope(frame.start, false) : 0;
	const offset = runningOffset(map, map.walls.indexOf(wall));
	const at = (u: number, y: number) => {
		const station = wallPoint(frame, u, y, depth);
		return { ...station, u: u + offset };
	};
	const [west, east] = [left + taper, right - taper];
	return [at(west, low), at(east, low), at(east, high), at(west, high)];
}

/** Large window with clipped corners inside the frame of a capsule. */
function porthole({ left, right, low, high }: BlockRect): Vector2[] {
	const [west, east, south, north] = [left + FRAME, right - FRAME, low + FRAME, high - FRAME];
	const clip = CLIP * Math.min(east - west, north - south);
	return [
		new Vector2(west + clip, south),
		new Vector2(east - clip, south),
		new Vector2(east, south + clip),
		new Vector2(east, north - clip),
		new Vector2(east - clip, north),
		new Vector2(west + clip, north),
		new Vector2(west, north - clip),
		new Vector2(west, south + clip)
	];
}
