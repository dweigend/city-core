/** Parts of the enclosure: tier shells, parapets, skin runs and projecting rooms. */

import { type CoarseSkin, coarseShell } from '../core/coarse-shell.ts';
import { hasParapet, parapet, tierShell } from '../core/tier-shell.ts';
import type { TubeBrush } from '../core/tube-brush.ts';
import { roomModule } from '../kit/room-kit.ts';
import {
	distantRect,
	FLAT_RELIEF,
	framedWindow,
	glazedCell,
	louverField,
	mullions,
	panePaint,
	ribbedRun,
	type WallRect
} from '../kit/skin-kit.ts';
import { PAINT, steelPaint, type TubePaint } from '../tube-paints.ts';
import { TUBE_COLOR, TUBE_SURFACE, type TubeColor } from '../tube-surfaces.ts';
import type { TubePart } from './part-budget.ts';
import { rollOf } from './part-ranks.ts';
import type { ProjectingRoom } from './projecting-rooms.ts';
import type { SkinCell, SkinMaterial, SkinRun } from './skin-plan.ts';
import type { TierPlan } from './tube-plan.ts';
import { wallPart } from './wall-part.ts';

/** Accents of studio bays and solid rooms. */
const STUDIO_COLORS: readonly TubeColor[] = [TUBE_COLOR.yellow, TUBE_COLOR.red, TUBE_COLOR.orange];
/** Paints that the distant shader turns into each skin. */
const DISTANT_PAINTS: Readonly<Record<SkinMaterial, TubePaint>> = {
	glass: PAINT.glass,
	milky: PAINT.fluted,
	solid: PAINT.skin,
	louver: PAINT.louver
};
/** Lowest storey and narrowest bay that receive a window in meters. */
const MIN_WINDOW = { height: 2, width: 1 } as const;
/** Share of closed cells without a window. */
const BLIND = 0.12;
/** Relief from which a rib counts as a silo without windows, in meters. */
const SILO = 0.6;
/** Infill of framed buildings from which the roof is translucent. */
const GLASS_ROOF = 0.3;

/** All parts that close the building; `isCoarse` merges the skin per wall, or into a loft's shell. */
export function skinParts(plan: TierPlan, isCoarse: boolean): TubePart[] {
	const { tier, axes, skin, pods } = plan;
	const { roof: top = tier, loft } = tier;
	const coarseLoft = isCoarse ? loft : undefined;
	const isLit = axes.frame * axes.infill > GLASS_ROOF && axes.opacity < 0.75;
	const roofPaint = isLit ? PAINT.fluted : PAINT.roof;
	return [
		{
			kind: 'shell',
			rank: 0,
			hasJoints: false,
			draw: (context) => {
				if (coarseLoft) coarseShell(context, tier, coarseLoft, coarseSkin(skin, roofPaint));
				else tierShell(context, tier, roofPaint);
			}
		},
		...top.dressed
			.filter((wall) => hasParapet(top, wall))
			.map((wall) => {
				const host = { key: `parapet/${wall.edgeIndex}`, wall };
				return wallPart(plan, 'parapet', host, (brush) => parapet(brush, top));
			}),
		...(isCoarse ? [] : skin).map((run) =>
			wallPart(plan, 'skin', run, (brush) => drawRun(brush, run))
		),
		...(isCoarse && !loft ? runsByWall(skin) : []).map((runs) => {
			const host = { key: `skin/wall/${runs[0].wall.edgeIndex}`, wall: runs[0].wall };
			return wallPart(plan, 'skin', host, (brush) => drawWall(brush, runs));
		}),
		...pods.map((pod) => wallPart(plan, 'pod', pod, (brush) => drawRoom(brush, plan, pod)))
	];
}

/** Distant look of the runs, sampled at the first bay of every wall. */
function coarseSkin(runs: readonly SkinRun[], roof: TubePaint): CoarseSkin {
	const paintAt = (edge: number, y: number) => {
		const run = runs.find(
			({ wall, column, cells }) =>
				wall.edgeIndex === edge &&
				column === 0 &&
				y >= cells[0].cell.storey.y0 &&
				y <= cells[cells.length - 1].cell.storey.y1
		);
		return run && { ...DISTANT_PAINTS[run.material], shade: 0.85, isDistant: true };
	};
	return { roof, bays: Math.max(0, ...runs.map(({ column }) => column)) + 1, paintAt };
}

function runsByWall(runs: readonly SkinRun[]): SkinRun[][] {
	return [...Map.groupBy(runs, ({ wall }) => wall).values()];
}

/** One distant rectangle over all runs of a wall, in the material of its first bay. */
function drawWall(brush: TubeBrush, runs: readonly SkinRun[]): void {
	const storeys = runs.flatMap(({ cells }) => cells.map(({ cell }) => cell.storey));
	const columns = runs.map(({ column }) => column);
	distantRect(brush, {
		x0: Math.min(...runs.map(({ x0 }) => x0)),
		x1: Math.max(...runs.map(({ x1 }) => x1)),
		y0: Math.min(...storeys.map(({ y0 }) => y0)),
		y1: Math.max(...storeys.map(({ y1 }) => y1)),
		bays: [Math.min(...columns), Math.max(...columns) + 1],
		storeys: [
			Math.min(...storeys.map(({ index }) => index)),
			Math.max(...storeys.map(({ index }) => index)) + 1
		],
		paint: DISTANT_PAINTS[runs[0].material]
	});
}

function drawRun(brush: TubeBrush, run: SkinRun): void {
	const { x0, x1, cells, column, material, relief } = run;
	const [first, last] = [cells[0].cell.storey, cells[cells.length - 1].cell.storey];
	const rect = { x0, x1, y0: first.y0, y1: last.y1 };
	if (brush.lod === 2) {
		const storeys = [first.index, last.index + 1] as const;
		const paint = DISTANT_PAINTS[material];
		distantRect(brush, { ...rect, bays: [column, column + 1], storeys, paint });
		return;
	}
	if (material === 'louver') {
		for (const cell of cells) louverField(brush, cellRect(run, cell));
		return;
	}
	const isPane = material === 'milky' && relief.depth < FLAT_RELIEF;
	if (material === 'glass' || isPane) drawGlazing(brush, run, rect);
	else drawRibs(brush, run, rect);
}

function drawGlazing(brush: TubeBrush, run: SkinRun, rect: WallRect): void {
	for (const cell of run.cells) {
		const { x0, x1, y0, y1 } = cellRect(run, cell);
		const paint = run.material === 'milky' ? PAINT.fluted : PAINT.glass;
		if (cell.isCovered) brush.panel(PAINT.skin, x0, x1, y0, y1, 0);
		else glazedCell(brush, { x0, x1, y0, y1 }, { ...paint, shade: cell.roll });
	}
	mullions(brush, rect);
}

/** Ribs with the heads of silos above the roof, and with seams or windows on shallow relief. */
function drawRibs(brush: TubeBrush, run: SkinRun, rect: WallRect): void {
	const { x0, x1, material, relief } = run;
	const isSilo = relief.depth > SILO;
	const solid = isSilo ? PAINT.stainless : PAINT.skin;
	const paint = material === 'milky' ? PAINT.fluted : solid;
	const y1 = rect.y1 + relief.head;
	ribbedRun(brush, { ...rect, ...relief, y1, paint });
	if (relief.head > 0) {
		const [left, right] = [x0 + relief.inset, x1 - relief.inset];
		brush.face(paint, [right, rect.y1, 0], [left, rect.y1, 0], [left, y1, 0], [right, y1, 0]);
	}
	if (isSilo) return;
	if (material === 'milky') drawSeams(brush, run);
	else drawWindows(brush, run);
}

/** Steel joints between the panels of a translucent shell. */
function drawSeams(brush: TubeBrush, { cells, x0, x1, relief }: SkinRun): void {
	if (brush.lod > 0) return;
	for (const { cell } of cells.slice(1)) {
		const y = cell.storey.y0;
		const seam = { x0: x0 + 0.05, x1: x1 - 0.05, y0: y - 0.03, y1: y + 0.03, z0: 0 };
		brush.box(PAINT.steel, { ...seam, z1: relief.depth + 0.02 });
	}
}

/** Ribbon windows in front of closed cells; some cells stay blind. */
function drawWindows(brush: TubeBrush, { cells, x0, x1, relief }: SkinRun): void {
	if (x1 - x0 < MIN_WINDOW.width) return;
	const inset = (x1 - x0) * 0.12;
	for (const { cell, roll, isCovered } of cells) {
		const { y0, y1, height } = cell.storey;
		if (isCovered || roll < BLIND || height < MIN_WINDOW.height) continue;
		const rect = { x0: x0 + inset, x1: x1 - inset, y0: y0 + height * 0.32, y1: y1 - height * 0.22 };
		framedWindow(brush, rect, relief.depth + 0.07, panePaint(roll));
	}
}

function drawRoom(brush: TubeBrush, { tier, axes }: TierPlan, room: ProjectingRoom): void {
	const { key, box, cell, isFramed, roll } = room;
	const color = STUDIO_COLORS[(cell.storey.index + cell.column) % STUDIO_COLORS.length];
	const solid = { surface: TUBE_SURFACE.corrugated, color };
	if (isFramed) {
		const isVaried = rollOf(tier, 'pod-steel', key) < 0.7 - axes.order;
		const paint = isVaried ? steelPaint(color) : PAINT.steel;
		roomModule(brush, { ...box, paint, infill: roomInfill(roll, axes.opacity, solid) });
		return;
	}
	brush.box(solid, box);
	if (brush.lod === 2) return;
	const { x0, x1, y0, y1, z1 } = box;
	const [inset, sill] = [(x1 - x0) * 0.24, y0 + (y1 - y0) * 0.38];
	brush.panel(panePaint(roll), x0 + inset, x1 - inset, sill, y1 - 0.3, z1 + 0.02);
}

/** Solid, milky or clear sides; opacity shifts the mixture. */
function roomInfill(roll: number, opacity: number, solid: TubePaint): TubePaint {
	if (roll < opacity * 0.4) return solid;
	return roll < opacity * 1.5 ? { ...PAINT.fluted, shade: 0.9 } : { ...PAINT.capsule, shade: 0.7 };
}

function cellRect({ x0, x1 }: SkinRun, { cell: { storey } }: SkinCell): WallRect {
	return { x0, x1, y0: storey.y0, y1: storey.y1 };
}
