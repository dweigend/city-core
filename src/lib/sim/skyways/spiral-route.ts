/**
 * Searches and smooths a facade-hugging ascending 3D spiral around a landmark tower.
 * Enforces width >= 1.5 m, self-overpass clearance >= clashGap, and post-search spline smoothing (T1).
 */

import type { CityUnit } from '../city/massing.ts';
import type { Section, Vec3 } from '../ports.ts';
import { buildSplineSections } from './chord.ts';
import { checkSectionsClear } from './clearance.ts';
import type { ClearanceWorld } from './clearance-world.ts';
import type { SkywayReservations } from './reservations.ts';
import type { SkywaysInputs } from './skyway-options.ts';
import { buildOffsetLoop, type LoopSample, sampleLoopAt } from './spiral-loop.ts';

/** Verified smoothed spiral centerline with its highest reached elevation. */
export interface FittedSpiral {
	readonly sections: readonly Section[];
	readonly length: number;
	readonly grade: number;
	readonly startY: number;
	readonly reachableSummitY: number;
}

interface TraceParams {
	readonly loop: readonly LoopSample[];
	readonly perim: number;
	readonly startAt: number;
	readonly dir: 1 | -1;
	readonly startY: number;
	readonly half: number;
	readonly inputs: SkywaysInputs;
}

const limits = {
	minWidth: 1.5,
	minClimb: 4.0,
	minLength: 22,
	stepArc: 2.2,
	smoothStep: 1.5,
	gradeFactor: 0.9,
	selfArcSkip: 12
} as const;

const startStarts: readonly (readonly [1 | -1, number])[] = [
	[1, 0],
	[1, 0.25],
	[1, 0.5],
	[1, 0.75],
	[-1, 0],
	[-1, 0.25],
	[-1, 0.5],
	[-1, 0.75]
];

/** Finds the highest-climbing verified smooth 3D spiral around one landmark tower. */
export function fitTowerSpiral(
	clearance: ClearanceWorld,
	reservations: SkywayReservations,
	tower: CityUnit,
	key: string,
	floorHeight: number,
	inputs: SkywaysInputs
): FittedSpiral | null {
	const half = Math.max(limits.minWidth, inputs.width) * 0.5;
	const grade = inputs.maxGrade * limits.gradeFactor;
	const minPerim = (inputs.clashGap + inputs.thickness + 0.25) / grade;
	const loop = buildOffsetLoop(tower.footprint, tower.center, half + 0.35, minPerim);
	if (!loop) return null;
	const baseY = tower.highGroundY + inputs.headroom + inputs.thickness + 0.22;
	const midY = Math.max(baseY + floorHeight * 2, (tower.highGroundY + tower.topY) * 0.45);
	const startYs = [baseY, baseY + floorHeight, baseY + floorHeight * 2, midY];
	let best: FittedSpiral | null = null;
	for (const startY of startYs) {
		const cand = searchAtLevel(clearance, reservations, tower, key, loop, startY, half, inputs);
		if (cand && isBetter(cand, best)) best = cand;
		if (best && best.reachableSummitY - best.startY >= 12) break;
	}
	return best;
}

function searchAtLevel(
	clearance: ClearanceWorld,
	reservations: SkywayReservations,
	tower: CityUnit,
	key: string,
	loop: readonly LoopSample[],
	startY: number,
	half: number,
	inputs: SkywaysInputs
): FittedSpiral | null {
	if (startY >= tower.topY - limits.minClimb) return null;
	const perim = loop[loop.length - 1].at;
	const rawList: Vec3[][] = [];
	for (const [dir, frac] of startStarts) {
		const pts = traceRawLoop(clearance, reservations, tower, key, {
			loop,
			perim,
			startAt: frac * perim,
			dir,
			startY,
			half,
			inputs
		});
		if (pts.length >= 10) rawList.push(pts);
	}
	rawList.sort((a, b) => b[b.length - 1][1] - b[0][1] - (a[a.length - 1][1] - a[0][1]));
	for (const raw of rawList.slice(0, 2)) {
		const ok = smoothAndVerify(clearance, reservations, raw, half, inputs, key);
		if (ok) return ok;
	}
	return null;
}

function traceRawLoop(
	clearance: ClearanceWorld,
	reservations: SkywayReservations,
	tower: CityUnit,
	key: string,
	p: TraceParams
): Vec3[] {
	const grade = p.inputs.maxGrade * limits.gradeFactor;
	const targetY = Math.max(p.startY + limits.minClimb, tower.topY - 0.35);
	const dY = limits.stepArc * grade;
	const maxSteps = Math.min(220, Math.ceil((targetY - p.startY) / dY) + 2);
	const raw: Vec3[] = [];
	for (let i = 0; i <= maxSteps; i++) {
		const s = (((p.startAt + i * limits.stepArc * p.dir) % p.perim) + p.perim) % p.perim;
		const xz = sampleLoopAt(p.loop, s);
		const y = Math.min(targetY, p.startY + i * dY);
		const pt: Vec3 = [xz[0], y, xz[1]];
		if (raw.length && !stepClear(clearance, reservations, raw[raw.length - 1], pt, p, key)) break;
		raw.push(pt);
		if (y >= targetY - 1e-3) break;
	}
	return raw;
}

function stepClear(
	clearance: ClearanceWorld,
	reservations: SkywayReservations,
	a: Vec3,
	b: Vec3,
	p: TraceParams,
	key: string
): boolean {
	const [dx, dz] = [b[0] - a[0], b[2] - a[2]];
	const len = Math.hypot(dx, dz);
	if (len < 1e-4) return false;
	const normal = [-dz / len, dx / len] as const;
	const pair: Section[] = [
		{ point: a, normal, at: 0, left: p.half, right: p.half },
		{ point: b, normal, at: len, left: p.half, right: p.half }
	];
	const { thickness, headroom, clashGap } = p.inputs;
	return (
		!checkSectionsClear(clearance, pair, { thickness, headroom }) &&
		!reservations.checkClash(pair, clashGap, key)
	);
}

function smoothAndVerify(
	clearance: ClearanceWorld,
	reservations: SkywayReservations,
	raw: readonly Vec3[],
	half: number,
	inputs: SkywaysInputs,
	key: string
): FittedSpiral | null {
	const sampled = buildSplineSections(raw, () => ({ left: half, right: half }), limits.smoothStep);
	const secs = sampled.sections;
	if (secs.length < 4 || sampled.length < limits.minLength) return null;
	const [startY, endY] = [secs[0].point[1], secs[secs.length - 1].point[1]];
	if (endY - startY < limits.minClimb || sampled.maxGrade > inputs.maxGrade + 1e-4) return null;
	const hit = checkSectionsClear(clearance, secs, {
		thickness: inputs.thickness,
		headroom: inputs.headroom
	});
	if (hit || reservations.checkClash(secs, inputs.clashGap, key)) return null;
	if (!checkSelfOverpass(secs, inputs.clashGap)) return null;
	return {
		sections: secs,
		length: sampled.length,
		grade: sampled.maxGrade,
		startY,
		reachableSummitY: endY
	};
}

function checkSelfOverpass(sections: readonly Section[], clashGap: number): boolean {
	return sections.every((a, i) => !hasLaterOverlap(sections, i, a, clashGap));
}

function hasLaterOverlap(
	sections: readonly Section[],
	startIndex: number,
	a: Section,
	clashGap: number
): boolean {
	for (let j = startIndex + 1; j < sections.length; j++) {
		const b = sections[j];
		if (b.at - a.at < limits.selfArcSkip) continue;
		const horiz = Math.hypot(b.point[0] - a.point[0], b.point[2] - a.point[2]);
		if (horiz < a.left + b.left + 0.4 && Math.abs(b.point[1] - a.point[1]) < clashGap) return true;
	}
	return false;
}

function isBetter(a: FittedSpiral, b: FittedSpiral | null): boolean {
	if (!b) return true;
	const [gainA, gainB] = [a.reachableSummitY - a.startY, b.reachableSummitY - b.startY];
	return Math.abs(gainA - gainB) > 0.5 ? gainA > gainB : a.reachableSummitY > b.reachableSummitY;
}
