/** Skin stage: one material and one rib profile per bay run, from flat glass to deep silos. */

import { clamp } from '../../facade/storey-bays.ts';
import type { TubeTier, TubeWall } from '../core/tube-types.ts';
import { mix } from '../core/vector-math.ts';
import type { FramePlan } from './frame-plan.ts';
import { ramp, rankOf, rollOf } from './part-ranks.ts';
import type { ServicePlan } from './service-plan.ts';
import type { Cell, SpaceProgram } from './space-program.ts';
import type { TubeAxes } from './tube-axes.ts';

/** Material of a cell. */
export type SkinMaterial = 'glass' | 'milky' | 'solid' | 'louver';

/** Ribs in front of the wall plane. */
export interface SkinRelief {
	/** Depth in meters. */
	readonly depth: number;
	readonly count: number;
	readonly fold: number;
	/** Free strip at both sides of the bay in meters. */
	readonly inset: number;
	/** Height of silo heads above the roof in meters. */
	readonly head: number;
}

/** Cell with its stable glow roll. */
export interface SkinCell {
	readonly cell: Cell;
	readonly material: SkinMaterial;
	readonly roll: number;
	/** Hidden behind a projecting room. */
	readonly isCovered: boolean;
}

/** Consecutive storeys of one bay with the same material. */
export interface SkinRun {
	readonly key: string;
	readonly wall: TubeWall;
	readonly column: number;
	readonly x0: number;
	readonly x1: number;
	readonly material: SkinMaterial;
	readonly cells: readonly SkinCell[];
	readonly relief: SkinRelief;
}

/** Rib depth of flutes in meters, and depth of silos relative to the bay. */
const FLUTE_DEPTH = 0.34;
const SILO_SHARE = 0.36;
/** Rib widths of flutes and pleats in meters. */
const RIB_WIDTHS = [1.05, 0.62] as const;
/** Relief from which flutes grow into silos, and height of their heads in meters. */
const SILO_START = 0.62;
const SILO_HEAD = 1.7;
/** Free strip at a silo relative to its bay. */
const SILO_GAP = 0.08;
/** Deepest relief behind ducts and gap between relief and columns in meters. */
const SERVICE_RELIEF = 0.1;
const COLUMN_GAP = 0.08;
/** Share of the bays whose mechanical cells open into louvers. */
const LOUVER_SHARE = 0.3;

/** Plans the skin of all dressed walls. */
export function planSkin(
	tier: TubeTier,
	axes: TubeAxes,
	{ clusters }: SpaceProgram,
	{ lanes }: ServicePlan,
	{ pods, columnRadius }: Pick<FramePlan, 'pods' | 'columnRadius'>
): SkinRun[] {
	const covered = new Set(pods.map(({ cell }) => cell.key));
	const room = columnRadius > 0 ? tier.exo - columnRadius - COLUMN_GAP : Infinity;
	return bayColumns(clusters.flatMap(({ cells }) => cells)).flatMap((column) => {
		const { wall, x0, x1 } = column[0];
		const isPassed = lanes.some((lane) => lane.wall === wall && lane.x > x0 && lane.x < x1);
		const cells = column.map((cell): SkinCell => {
			const roll = rollOf(tier, 'window', cell.key);
			const material = materialOf(tier, axes, cell);
			return { cell, roll, material, isCovered: covered.has(cell.key) };
		});
		return splitRuns(cells).map((run): SkinRun => {
			const { material, cell } = run[0];
			const relief = reliefOf(axes, x1 - x0, material, isPassed ? SERVICE_RELIEF : room);
			const isTop = !tier.isCovered && run[run.length - 1].cell.storey.y1 >= tier.height - 1e-6;
			const hasHead = isTop && !isPassed && !tier.loft;
			return {
				key: `skin/${cell.key}`,
				wall,
				column: cell.column,
				x0,
				x1,
				material,
				cells: run,
				relief: hasHead ? relief : { ...relief, head: 0 }
			};
		});
	});
}

/** Groups cells into the bays of their walls, from the bottom storey up. */
function bayColumns(cells: readonly Cell[]): Cell[][] {
	const columns = new Map<string, Cell[]>();
	for (const cell of cells) {
		const key = `${cell.wall.edgeIndex}/${cell.column}`;
		const column = columns.get(key);
		if (column) column.push(cell);
		else columns.set(key, [cell]);
	}
	return [...columns.values()];
}

/** Clear cells turn milky and milky cells turn solid one by one while `opacity` grows. */
function materialOf(
	tier: TubeTier,
	{ opacity, order }: TubeAxes,
	{ key, column, storey, use, wall, isPlant }: Cell
): SkinMaterial {
	const bay = `${wall.edgeIndex}/${column}`;
	const isLouvered = use === 'mechanical' && rollOf(tier, 'louver', bay) < LOUVER_SHARE;
	if (isPlant || isLouvered) return 'louver';
	// The program bends the mixture most where the skin is undecided.
	const bias = { atrium: -0.3, office: 0, workshop: 0.15, mechanical: 0.3 }[use];
	const swing = bias * opacity * (1 - opacity) * 4 * (1 - order * 0.6);
	const solidity = clamp(opacity + swing, 0, 1);
	const isUnified = rollOf(tier, 'skin-column', bay) < order;
	const series = isUnified ? { key: bay, index: column } : { key, index: column + storey.index };
	const rank = rankOf(tier, { kind: 'skin', ...series }, order);
	if (rank < solidity * 2 - 1) return 'solid';
	return rank < 1 - solidity * 2 ? 'glass' : 'milky';
}

function splitRuns(cells: readonly SkinCell[]): SkinCell[][] {
	const runs: SkinCell[][] = [];
	for (const cell of cells) {
		const last = runs[runs.length - 1];
		if (last?.[0].material === cell.material) last.push(cell);
		else runs.push([cell]);
	}
	return runs;
}

/** Continuous profile: `relief` deepens flutes and widens them into silos, `fold` creases them. */
function reliefOf(
	{ relief, fold, crown }: TubeAxes,
	width: number,
	material: SkinMaterial,
	limit: number
): SkinRelief {
	const isRibbed = material === 'milky' || material === 'solid';
	const silo = ramp(relief, SILO_START, 1);
	const flute = ramp(relief, 0, SILO_START) * FLUTE_DEPTH;
	const depth = isRibbed ? Math.min(limit, mix(flute, width * SILO_SHARE, silo)) : 0;
	const pitch = mix(mix(...RIB_WIDTHS, fold), width, silo);
	return {
		depth,
		fold,
		count: Math.max(1, Math.round(width / pitch)),
		inset: silo * width * SILO_GAP,
		head: isRibbed ? silo * SILO_HEAD * crown : 0
	};
}
