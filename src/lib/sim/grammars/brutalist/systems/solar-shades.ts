/** Projects hood plates and leaning fins in front of the walls that a Solar design sets back. */

import { type SurfacePoint, wallPoint } from '../core/brutalist-frame.ts';
import { voidSpan } from '../core/brutalist-ring.ts';
import { type BlockFace, castBlock, EMBED } from '../core/cast-block.ts';
import { runningOffset, stepPoint } from '../core/step-chart.ts';
import { FIN, type StepSite } from '../core/step-fronts.ts';

/** Underside and top of a hood plate around its storey line in meters. */
const PLATE = { below: 0.16, above: 0.08 } as const;
/** Shadow joint in meters between a plate and a neighbor of another depth. */
const JOINT = 0.03;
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

/** Steps of the hood edge and of the wall behind it, null without a shade. */
type ShadeSpan = readonly [front: number, back: number] | null;

/** Neighboring cells from `from` up to `to` with one common shade. */
interface ShadeRun {
	readonly from: number;
	readonly to: number;
	readonly span: NonNullable<ShadeSpan>;
}

/** Shades every wall with its own depth; `shades` follows the walls of the map. */
export function castShades(build: StepSite, shades: readonly WallShade[]): number {
	const { walls, rows, unit } = build.map;
	const steps = walls.flatMap(({ bays }, i) => Array<number>(bays).fill(shades[i].steps));
	const spans = rows.map((row) =>
		row.map((back, ring): ShadeSpan => {
			const front = Math.max(0, back - steps[ring]);
			return (back - front) * unit < MIN_SHADE ? null : [front, back];
		})
	);
	for (const [index, { first, bays }] of walls.entries()) {
		// The roof itself shades the highest storey.
		for (const [row, ring] of spans.slice(0, -1).entries())
			shadeRuns(ring.slice(first, first + bays)).forEach((run) => {
				hoodPlate(build, index, row + 1, run, ring);
			});
		fins(build, index, spans, shades[index]);
	}
	return 0;
}

function shadeRuns(spans: readonly ShadeSpan[]): ShadeRun[] {
	const runs: ShadeRun[] = [];
	for (const [i, span] of spans.entries()) {
		const last = runs[runs.length - 1];
		if (!span) continue;
		if (last?.to === i && isEqual(last.span, span)) runs[runs.length - 1] = { ...last, to: i + 1 };
		else runs.push({ from: i, to: i + 1, span });
	}
	return runs;
}

function isEqual(a: ShadeSpan, b: ShadeSpan): boolean {
	return a?.[0] === b?.[0] && a?.[1] === b?.[1];
}

/** Lays a plate over one storey line; plates of equal depth join, others keep a joint. */
function hoodPlate(
	{ map, site }: StepSite,
	index: number,
	line: number,
	{ from, to, span }: ShadeRun,
	ring: readonly ShadeSpan[]
): void {
	const { frame, first } = map.walls[index];
	const [before, after] = [from - 1, to].map((bay) => ring[(first + bay + map.count) % map.count]);
	const [start, end] = [before, after].map((beside) => isEqual(beside, span));
	const at = (station: number, shift: number, step: number, y: number): SurfacePoint => {
		const { point, u } = stepPoint(map, index, station, step, y);
		return { point: point.addScaledVector(frame.along, shift), u: u + shift };
	};
	const left = before && !start ? JOINT : 0;
	const right = after && !end ? -JOINT : 0;
	const low = map.levels[line] - PLATE.below;
	const high = map.levels[line] + PLATE.above;
	const face = (step: number): BlockFace => [
		at(from, left, step, low),
		at(to, right, step, low),
		at(to, right, step, high),
		at(from, left, step, high)
	];
	const back = face(span[1] + EMBED / map.unit);
	castBlock(site.streams.opaque, face(span[0]), back, { start, end });
}

/** Stands fins on the inner bay axes and on the webs between the slots of every window. */
function fins(
	build: StepSite,
	index: number,
	spans: readonly (readonly ShadeSpan[])[],
	{ lean, share }: WallShade
): void {
	const { map, seats, lod } = build;
	const { first, bays, pitch } = map.walls[index];
	const slots = lod === 2 ? 1 : (seats[index].slots ?? 1);
	const spacing = (pitch * share + FIN) / slots;
	const column = (station: number, shade: (row: readonly ShadeSpan[]) => ShadeSpan) => {
		for (const run of shadeRuns(spans.map(shade))) fin(build, index, station, run, lean);
	};
	for (let bay = 0; bay < bays; bay++) {
		const ring = first + bay;
		const window = (bay + (1 - share) / 2) * pitch;
		if (bay > 0) column(bay * pitch, (row) => outermost(row[ring - 1], row[ring]));
		for (let i = 1; i < slots; i++) column(window + i * spacing - FIN / 2, (row) => row[ring]);
	}
}

/** Shade of the wall that stands further out, which owns the fin between two bays. */
function outermost(left: ShadeSpan, right: ShadeSpan): ShadeSpan {
	if (!left || !right) return left ?? right;
	return left[1] <= right[1] ? left : right;
}

/** Stands one fin over all storeys of a run unless it would meet the shades around a corner. */
function fin(
	{ map, site }: StepSite,
	index: number,
	station: number,
	{ from, to, span: [front, back] }: ShadeRun,
	lean: number
): void {
	const near = front * map.unit + FIN_SETBACK;
	const far = back * map.unit + EMBED;
	const frames = map.walls.map((wall) => wall.frame);
	const [nearSpan, farSpan] = [near, far].map((depth) => voidSpan(frames, index, depth));
	if (station < farSpan[0] || station > farSpan[1]) return;
	const tip = Math.max(nearSpan[0], Math.min(nearSpan[1], station + lean * (far - near)));
	const low = map.levels[from] - FIN_FOOT;
	const high = map.levels[to] + FIN_FOOT;
	const offset = runningOffset(map, index);
	const face = (u: number, depth: number): BlockFace => {
		const at = (side: number, y: number): SurfacePoint => {
			const point = wallPoint(frames[index], u + (side * FIN_WIDTH) / 2, y, depth);
			return { ...point, u: point.u + offset };
		};
		return [at(-1, low), at(1, low), at(1, high), at(-1, high)];
	};
	castBlock(site.streams.opaque, face(tip, near), face(station, far));
}
