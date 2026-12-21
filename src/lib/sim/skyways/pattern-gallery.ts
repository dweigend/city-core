/**
 * Implements the 'gallery' Skyways pattern: fits continuous facade-hugging exterior gallery ribbons
 * around dry building footprints and links facing gallery edges with curved cross-street bridges.
 */

import type { CityUnit } from '../city/massing.ts';
import { edges, type Point } from '../grid/planar-geometry.ts';
import type { LinkReport, Section, Vec2 } from '../ports.ts';
import { rightXZ, unitXZ } from './chord.ts';
import { checkSectionsClear } from './clearance.ts';
import type { SkywayWorldIndex } from './clearance-world.ts';
import { connectGalleryBridges, type GallerySocket } from './gallery-bridges.ts';
import type { SkywayReservations } from './reservations.ts';
import type { SkywaysInputs } from './skyway-options.ts';
import type { SkywayLayerPlan, SkywayRun } from './skyway-plan.ts';

interface GalleryContext {
	readonly world: SkywayWorldIndex;
	readonly child: string;
	readonly inputs: SkywaysInputs;
	readonly floorHeight: number;
	readonly reservations: SkywayReservations;
	readonly runs: SkywayRun[];
	readonly sockets: GallerySocket[];
	readonly reports: LinkReport[];
}

const limits = { facadeGap: 0.08, minEdge: 6, minRun: 4.5, step: 1.2 } as const;

/** Evaluates one 'gallery' layer: exterior perimeter ribbons plus curved cross-street bridges. */
export function buildGalleryLayer(
	world: SkywayWorldIndex,
	child: string,
	revision: number,
	inputs: SkywaysInputs,
	floorHeight: number,
	reservations: SkywayReservations
): SkywayLayerPlan {
	const ctx: GalleryContext = {
		world,
		child,
		inputs,
		floorHeight,
		reservations,
		runs: [],
		sockets: [],
		reports: []
	};
	for (const unit of world.unitByKey.values()) fitUnitGalleries(ctx, unit);
	connectGalleryBridges(world, child, inputs, ctx.sockets, reservations, ctx.runs, ctx.reports);
	return Object.freeze({
		key: child,
		pattern: inputs.pattern,
		revision,
		runs: Object.freeze(ctx.runs),
		pads: Object.freeze([]),
		patches: Object.freeze([]),
		cores: Object.freeze([]),
		reports: Object.freeze(ctx.reports)
	});
}

function fitUnitGalleries(ctx: GalleryContext, unit: CityUnit): void {
	if (unit.floors < ctx.inputs.galleryLevel + 1) return;
	const y = (unit.groundFloor + ctx.inputs.galleryLevel) * ctx.floorHeight;
	const half = ctx.inputs.width * 0.5;
	const offset = limits.facadeGap + half;
	const ringEdges = edges(unit.footprint);
	for (let i = 0; i < ringEdges.length; i++) {
		fitFacadeEdge(ctx, unit, ringEdges[i][0], ringEdges[i][1], y, offset, half, i);
	}
}

function fitFacadeEdge(
	ctx: GalleryContext,
	unit: CityUnit,
	a: Point,
	b: Point,
	y: number,
	offset: number,
	half: number,
	edgeIdx: number
): void {
	const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
	if (len < limits.minEdge) return;
	const [tx, tz] = unitXZ(b[0] - a[0], b[1] - a[1]);
	const out = outwardOf(a, b, unit.center);
	const samples = sampleEdgeRibbon(a, b, y, offset, half, tx, tz, out, len);
	extractClearRuns(ctx, unit, samples, out, `${ctx.child}:gal-${unit.key}-e${edgeIdx}`);
}

function sampleEdgeRibbon(
	a: Point,
	b: Point,
	y: number,
	offset: number,
	half: number,
	tx: number,
	tz: number,
	out: Vec2,
	len: number
): Section[] {
	const steps = Math.max(3, Math.ceil(len / limits.step));
	const normal = rightXZ(tx, tz);
	const sections: Section[] = [];
	for (let i = 0; i <= steps; i++) {
		const t = i / steps;
		const px = a[0] + (b[0] - a[0]) * t + out[0] * offset;
		const pz = a[1] + (b[1] - a[1]) * t + out[1] * offset;
		sections.push(
			Object.freeze({
				point: Object.freeze([px, y, pz] as const),
				normal: Object.freeze(normal),
				at: t * len,
				left: half,
				right: half
			})
		);
	}
	return sections;
}

function extractClearRuns(
	ctx: GalleryContext,
	unit: CityUnit,
	samples: readonly Section[],
	out: Vec2,
	prefix: string
): void {
	let start = 0;
	for (let i = 1; i <= samples.length; i++) {
		const ok =
			i < samples.length && isStepClear(ctx, samples[i - 1], samples[i], `${prefix}-${start}`);
		if (ok) continue;
		const slice = samples.slice(start, i);
		start = i;
		if (slice.length >= 2 && slice[slice.length - 1].at - slice[0].at >= limits.minRun) {
			commitGalleryRun(ctx, unit, slice, out, `${prefix}-r${ctx.runs.length}`);
		}
	}
}

function isStepClear(ctx: GalleryContext, a: Section, b: Section, key: string): boolean {
	const pair = [a, b];
	const { thickness, headroom, clashGap } = ctx.inputs;
	return (
		!checkSectionsClear(ctx.world.clearance, pair, { thickness, headroom }) &&
		!ctx.reservations.checkClash(pair, clashGap, key)
	);
}

function commitGalleryRun(
	ctx: GalleryContext,
	unit: CityUnit,
	sections: readonly Section[],
	out: Vec2,
	key: string
): void {
	const baseAt = sections[0].at;
	const norm = sections.map((s) => Object.freeze({ ...s, at: s.at - baseAt }));
	const length = norm[norm.length - 1].at;
	const run: SkywayRun = Object.freeze({
		key,
		child: ctx.child,
		kind: 'gallery',
		sections: Object.freeze(norm),
		thickness: ctx.inputs.thickness,
		grade: 0,
		length,
		rise: 0,
		capStart: 'flat',
		capEnd: 'flat'
	});
	ctx.reservations.reserveRun(run);
	ctx.runs.push(run);
	const mid = norm[Math.floor(norm.length * 0.5)];
	const reach = mid.left + 0.04;
	ctx.sockets.push({
		key: `${key}/out`,
		runKey: key,
		unit: unit.key,
		landmass: unit.landmass,
		point: [mid.point[0] + out[0] * reach, mid.point[1], mid.point[2] + out[1] * reach],
		normal: [out[0], 0, out[1]]
	});
}

function outwardOf(a: Point, b: Point, center: Point): Vec2 {
	const [tx, tz] = unitXZ(b[0] - a[0], b[1] - a[1]);
	const [nx, nz] = rightXZ(tx, tz);
	const mx = (a[0] + b[0]) * 0.5 - center[0];
	const mz = (a[1] + b[1]) * 0.5 - center[1];
	return nx * mx + nz * mz >= 0 ? [nx, nz] : [-nx, -nz];
}
