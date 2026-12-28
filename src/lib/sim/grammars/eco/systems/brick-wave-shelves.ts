/** Deep cubic planter shelves beside the brick wave. */

import { MaterialRole } from '../../facade/facade-types.ts';
import { gradedAt } from '../core/eco-frame.ts';
import { clamp, rollOf } from '../core/eco-layout.ts';
import { SLAB_BAND, type WaveFrame } from './brick-wave-contour.ts';
import { buildBed } from './brick-wave-planting.ts';
import { BLOCK_STOREYS, type ZoneRun } from './brick-wave-zones.ts';

const BOARD = 0.035;
/** Shelf boards stay behind the edges of the upright boards. */
const SETBACK = 0.03;
/** Triangles of one open compartment with its share of the boards. */
const COMPARTMENT_TRIANGLES = 10;
const LEVELS = [3, 2, 1] as const;

/** Builds a waffle of upright and level boards from the wall outward, with beds inside. */
export function buildShelves(frame: WaveFrame, run: ZoneRun): void {
	const { context, opaque, inset, reach } = frame;
	const { storey, bays, x0, x1 } = run;
	const { y0, height } = storey;
	const front = gradedAt(frame, 0.18 + 0.4 * reach, [(x0 + x1) / 2, y0], [0.1, reach]);
	const levels = LEVELS[context.lod];
	const thickness = BOARD * (0.7 + context.params.solid);
	opaque.paint(0.55, 0.1, 0.85);
	const { timber } = MaterialRole;
	for (let level = 0; level < levels; level++) {
		const y = y0 + (level * height) / levels;
		opaque.sweep([timber, timber, timber, null], [x0, x1], () => [
			[-inset, y - thickness],
			[front - SETBACK, y - thickness],
			[front - SETBACK, y + thickness],
			[-inset, y + thickness]
		]);
	}
	const columns = columnsPerBay(frame, run);
	// Masonry with a lower edge follows above the last storey of a block.
	const crown = storey.y1 - (storey.index % BLOCK_STOREYS === BLOCK_STOREYS - 1 ? SLAB_BAND : 0);
	const pitch = bays[0].width / columns;
	for (let i = 0; i <= bays.length * columns; i++) {
		const x = clamp(bays[0].x0 + i * pitch, x0, x1);
		opaque.paint(0.5, 0.1, 0.9);
		opaque.sweep([null, timber, null, null], [x - thickness, x + thickness], () => [
			[-inset, y0],
			[front, y0],
			[front, crown],
			[-inset, crown]
		]);
	}
	for (const { key, x0: start } of bays) {
		const grid = { start, pitch, columns, levels, front, key: `${key}/${storey.index}` };
		plantShelves(frame, run, grid);
	}
}

function columnsPerBay({ context, detail }: WaveFrame, { bays }: ZoneRun): number {
	const { width } = bays[0];
	if (context.lod > 0) return Math.max(1, Math.round(width / 2.8));
	const affordable = Math.floor(detail.room / COMPARTMENT_TRIANGLES / LEVELS[0]);
	return clamp(Math.round(width / 0.95), 2, Math.max(2, affordable));
}

/** Compartments of one bay in meters. */
interface ShelfGrid {
	readonly key: string;
	readonly start: number;
	readonly pitch: number;
	readonly columns: number;
	readonly levels: number;
	readonly front: number;
}

/** Fills compartments with beds of uneven height, more of them where the design is greener. */
function plantShelves(
	{ context, tier, opaque }: WaveFrame,
	{ storey }: ZoneRun,
	grid: ShelfGrid
): void {
	const { greenery, solid } = context.params;
	const { start, pitch, levels, front } = grid;
	const step = storey.height / levels;
	const count = grid.columns * levels;
	for (let i = 0; i < count; i++) {
		const roll = rollOf(tier, 'bed', `${grid.key}/${i}`);
		if (roll >= greenery) continue;
		const x = start + (i % grid.columns) * pitch;
		buildBed(opaque, {
			x0: x + BOARD * (0.7 + solid),
			x1: x + pitch - BOARD * (0.7 + solid),
			back: front - 0.7,
			front: front + 0.06,
			y: storey.y0 + Math.floor(i / grid.columns) * step + 0.02,
			rise: step * (0.3 + 0.4 * greenery + 0.25 * (roll / greenery))
		});
	}
}
