/** Brick wave at LOD 2: masonry blocks on procedural cells, with shelf edges or mesh balconies. */

import { MaterialRole } from '../../facade/facade-types.ts';
import { buildBackdrop } from '../core/eco-frame.ts';
import type { EcoTopology } from '../eco-params.ts';
import type { WaveFrame } from './brick-wave-contour.ts';
import { BLOCK_STOREYS, planZones, type ZoneRun } from './brick-wave-zones.ts';

const TERRACOTTA = 0.5;
/** Height share and lift of the dark openings on a block. */
const OPENING = 0.5;
const LIFT = 0.02;

/** Builds blocks over all storeys whose masonry covers the same bays. */
export function buildDistantWave(frame: WaveFrame, topology: EcoTopology): void {
	buildBackdrop(frame, 0);
	const runs = frame.tier.facadeStoreys.flatMap((storey) => planZones(frame, topology, storey));
	const blocks = new Map<string, ZoneRun[]>();
	for (const run of runs) {
		if (run.kind !== 'brick') {
			buildEdge(frame, run);
			continue;
		}
		const block = Math.floor(run.storey.index / (topology === 'cross' ? Infinity : BLOCK_STOREYS));
		const key = `${run.x0.toFixed(2)}/${block}`;
		blocks.set(key, [...(blocks.get(key) ?? []), run]);
	}
	for (const block of blocks.values()) buildBlock(frame, block);
}

function buildBlock({ opaque, reach }: WaveFrame, runs: readonly ZoneRun[]): void {
	const [{ x0, x1, storey }] = runs;
	const { y1 } = runs[runs.length - 1].storey;
	const z = reach * 0.75;
	const role = MaterialRole.accent;
	opaque.paint(0.55, TERRACOTTA, 0.92);
	opaque.sweep([role, role, role, null], [x0, x1], () => [
		[0, storey.y0 + 0.1],
		[z, storey.y0 + 0.35],
		[z, y1 - 0.15],
		[0, y1 - 0.05]
	]);
	opaque.paint(0.3, 0.1, 0.4);
	for (const run of runs) buildOpenings(opaque, run, z + LIFT);
}

/** One dark diamond in every other bay, where the masonry of closer levels has its opening. */
function buildOpenings(opaque: WaveFrame['opaque'], run: ZoneRun, z: number): void {
	const { y0, height, index } = run.storey;
	const [y, rise] = [y0 + height * 0.55, (height * OPENING) / 2];
	for (const { x, width, index: column } of run.bays) {
		if ((column + index) % 2 !== 0) continue;
		const half = width * 0.34;
		opaque.quad(
			MaterialRole.spandrel,
			x,
			y - rise,
			z,
			x + half,
			y,
			z,
			x,
			y + rise,
			z,
			x - half,
			y,
			z
		);
	}
}

/** Yellow parapet of one storey, or the timber shelf edge in the middle of a block. */
function buildEdge({ opaque, reach }: WaveFrame, run: ZoneRun): void {
	const { x0, x1, kind } = run;
	const { y0, index } = run.storey;
	const isMesh = kind === 'cross';
	if (!isMesh && index % BLOCK_STOREYS === 0) return;
	const role = isMesh ? MaterialRole.metal : MaterialRole.timber;
	const [low, high] = isMesh ? [y0, y0 + 1] : [y0 + 0.1, y0 + 0.4];
	if (isMesh) opaque.paint(0.75, 0.86, 0.95);
	else opaque.paint(0.55, 0.1, 0.9);
	const z = reach * 0.55;
	opaque.quad(role, x0, low, 0, x1, low, 0, x1, high, z, x0, high, z);
	opaque.quad(role, x0, high, z, x1, high, z, x1, high, 0, x0, high, 0);
}
