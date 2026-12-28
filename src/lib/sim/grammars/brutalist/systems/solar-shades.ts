/** Projects hood plates and leaning fins in front of the walls that a Solar design sets back. */

import { type SurfacePoint, wallPoint } from '../core/brutalist-frame.ts';
import { voidSpan } from '../core/brutalist-ring.ts';
import { type BlockFace, castBlock, EMBED } from '../core/cast-block.ts';
import { runningOffset, stepPoint } from '../core/step-chart.ts';
import { FIN, type StepSite } from '../core/step-fronts.ts';
import { type StepRectangle, stepRectangles } from '../core/step-map.ts';

/** Underside and top of a hood plate around its storey line in meters. */
const PLATE = { below: 0.16, above: 0.08 } as const;
/** Thickness of a fin, and its setback behind the edge of the plates in meters. */
const FIN_WIDTH = 0.13;
const FIN_SETBACK = 0.12;
/** Depth in meters by which a fin sinks into the plate or ledge at both ends. */
const FIN_FOOT = 0.02;
/** Shallowest shade in meters that casts plates and fins. */
const MIN_SHADE = 0.3;

/** Shade in front of one wall. */
export interface WallShade {
	/** Steps by which the wall stands behind the edge of its hoods. */
	readonly steps: number;
	/** Offset of the fins along the wall per meter of depth, against the rays. */
	readonly lean: number;
	/** Clear width of a window as a share of its bay. */
	readonly share: number;
}

/** Shades every wall with its own depth; `shades` follows the walls of the map. */
export function castShades(build: StepSite, shades: readonly WallShade[]): number {
	const { map } = build;
	for (const [index, wall] of map.walls.entries()) {
		const { steps } = shades[index];
		if (wall.frame.party || steps === 0) continue;
		const step = (bay: number, row: number) => map.rows[row][wall.first + bay];
		stepRectangles(wall.bays, map.rows.length, step).forEach((area) => {
			const back = step(area.bay, area.row);
			const front = Math.max(0, back - steps);
			if ((back - front) * map.unit < MIN_SHADE) return;
			hoodPlates(build, index, area, [front, back]);
			fins(build, index, area, [front, back], shades[index]);
		});
	}
	return 0;
}

/** Lays one plate over every storey of an area; the roof itself shades the highest one. */
function hoodPlates(
	{ map, site }: StepSite,
	index: number,
	{ bay, bays, row, rows }: StepRectangle,
	[front, back]: readonly [number, number]
): void {
	for (let line = row + 1; line <= Math.min(row + rows, map.rows.length - 1); line++) {
		const low = map.levels[line] - PLATE.below;
		const high = map.levels[line] + PLATE.above;
		const face = (step: number): BlockFace => [
			stepPoint(map, index, bay, step, low),
			stepPoint(map, index, bay + bays, step, low),
			stepPoint(map, index, bay + bays, step, high),
			stepPoint(map, index, bay, step, high)
		];
		castBlock(site.streams.opaque, face(front), face(back + EMBED / map.unit));
	}
}

/** Stands fins on the bay axes and on the webs between the slots of every window. */
function fins(
	{ map, site, seats, lod }: StepSite,
	index: number,
	area: StepRectangle,
	[front, back]: readonly [number, number],
	{ lean, share }: WallShade
): void {
	const { frame, pitch } = map.walls[index];
	const near = front * map.unit + FIN_SETBACK;
	const far = back * map.unit + EMBED;
	const low = map.levels[area.row] - FIN_FOOT;
	const high = map.levels[area.row + area.rows] + FIN_FOOT;
	const offset = runningOffset(map, index);
	const frames = map.walls.map((wall) => wall.frame);
	const [nearSpan, farSpan] = [near, far].map((depth) => voidSpan(frames, index, depth));
	const slots = lod === 2 ? 1 : (seats[index].slots ?? 1);
	for (const station of finStations(area, pitch, share, slots)) {
		if (station < farSpan[0] || station > farSpan[1]) continue;
		const tip = Math.max(nearSpan[0], Math.min(nearSpan[1], station + lean * (far - near)));
		const face = (u: number, depth: number): BlockFace => {
			const at = (side: number, y: number): SurfacePoint => {
				const point = wallPoint(frame, u + (side * FIN_WIDTH) / 2, y, depth);
				return { ...point, u: point.u + offset };
			};
			return [at(-1, low), at(1, low), at(1, high), at(-1, high)];
		};
		castBlock(site.streams.opaque, face(tip, near), face(station, far));
	}
}

function finStations({ bay, bays }: StepRectangle, pitch: number, share: number, slots: number) {
	const spacing = (pitch * share + FIN) / slots;
	return Array.from({ length: bays + 1 }, (_, i) => {
		const axis = (bay + i) * pitch;
		const window = axis + (pitch * (1 - share)) / 2;
		const webs = Array.from(
			{ length: i < bays ? slots - 1 : 0 },
			(_, j) => window + (j + 1) * spacing - FIN / 2
		);
		return [axis, ...webs];
	}).flat();
}
