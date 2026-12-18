/**
 * Fits tangential street-flank ground off-ramps and lateral facade dock bridges for a 3D spiral.
 * Ground off-ramps use kind='adapter' (unified allowGroundTouch truth) at <= maxGrade.
 */

import type { CityUnit } from '../city/massing.ts';
import type { LinkReport, Port, Section } from '../ports.ts';
import { buildChordSections, facingCos, type SampledRun, unitXZ } from './chord.ts';
import { checkSectionsClear } from './clearance.ts';
import { buildFacadeFlarePatches } from './patch.ts';
import type { SkywayWorldIndex } from './pattern-requests.ts';
import type { SkywayReservations } from './reservations.ts';
import type { SkywaysInputs } from './skyway-options.ts';
import type { SkywayPatch, SkywayRun } from './skyway-plan.ts';

/** Mutable layer collector passed from pattern-spiral into off-ramp and dock fitting. */
export interface SpiralAttachTarget {
	readonly world: SkywayWorldIndex;
	readonly child: string;
	readonly inputs: SkywaysInputs;
	readonly reservations: SkywayReservations;
	readonly runs: SkywayRun[];
	readonly patches: SkywayPatch[];
	readonly reports: LinkReport[];
}

const limits = { minOff: 10, maxOff: 95, minDock: 0.9, maxDock: 24 } as const;

/** Fits one tangential grounded off-ramp from the spiral's base down to a street-flank ground port. */
export function attachSpiralOffRamp(
	target: SpiralAttachTarget,
	spiral: SkywayRun,
	landmass: number
): boolean {
	const groundPorts = [...target.world.portByKey.values()].filter(
		(p) => p.kind === 'ground' && p.landmass === landmass
	);
	for (let i = 0; i <= Math.min(8, spiral.sections.length - 2); i += 2) {
		const [s0, s1] = [spiral.sections[i], spiral.sections[i + 1]];
		const backDir = unitXZ(s0.point[0] - s1.point[0], s0.point[2] - s1.point[2]);
		const ranked = groundPorts
			.map((port) => ({ port, score: scoreOffRampPort(s0, backDir, port, target.inputs) }))
			.filter((it): it is { readonly port: Port; readonly score: number } => it.score !== null)
			.sort((a, b) => a.score - b.score);
		if (ranked.slice(0, 8).some(({ port }) => tryOffRamp(target, spiral, s0, backDir, port)))
			return true;
	}
	return false;
}

/** Connects lateral curved docks with facade flare patches from the spiral to facing tower ports. */
export function attachSpiralDocks(
	target: SpiralAttachTarget,
	spiral: SkywayRun,
	tower: CityUnit
): number {
	const ports = [...target.world.portByKey.values()].filter(
		(p) => p.unit === tower.key && p.kind !== 'core' && p.kind !== 'ground'
	);
	const dockedLevels = new Set<number>();
	let count = 0;
	for (const port of ports) {
		if (count >= target.inputs.maxLinks || dockedLevels.has(port.level)) continue;
		const sec = nearestSectionForPort(spiral.sections, port, target.inputs);
		if (sec && tryDockBridge(target, spiral, sec, port, tower.key)) {
			dockedLevels.add(port.level);
			count++;
		}
	}
	return count;
}

function scoreOffRampPort(
	s0: Section,
	backDir: readonly [number, number],
	port: Port,
	inputs: SkywaysInputs
): number | null {
	const [dx, dz] = [port.point[0] - s0.point[0], port.point[2] - s0.point[2]];
	const span = Math.hypot(dx, dz);
	if (span < limits.minOff || span > limits.maxOff) return null;
	const rise = Math.abs(s0.point[1] - (port.point[1] + inputs.thickness));
	if ((1.08 * rise) / span > inputs.maxGrade) return null;
	const align = (backDir[0] * dx + backDir[1] * dz) / span;
	return align < 0.1 ? null : span + (1 - align) * 20;
}

function tryOffRamp(
	target: SpiralAttachTarget,
	spiral: SkywayRun,
	s0: Section,
	backDir: readonly [number, number],
	port: Port
): boolean {
	const { inputs, reservations, world } = target;
	const key = `${spiral.key}-offramp`;
	const half = Math.max(0.75, Math.min(s0.left, inputs.width * 0.5));
	const endPt = [port.point[0], port.point[1] + inputs.thickness, port.point[2]] as const;
	const endDir = unitXZ(endPt[0] - s0.point[0], endPt[2] - s0.point[2]);
	const sampled = buildChordSections(
		{ point: s0.point, dirXZ: backDir, halfWidth: half },
		{ point: endPt, dirXZ: endDir, halfWidth: half },
		{ step: 1.0, minHandle: 3.0, yCurve: 'linear' }
	);
	if (sampled.maxGrade > inputs.maxGrade + 1e-4) return false;
	const opts = { thickness: inputs.thickness, headroom: inputs.headroom, allowGroundTouch: true };
	if (
		checkSectionsClear(world.clearance, sampled.sections, opts) ||
		reservations.checkClash(sampled.sections, inputs.clashGap, new Set([key, spiral.key]))
	)
		return false;
	const run: SkywayRun = Object.freeze({
		key,
		child: target.child,
		kind: 'adapter',
		sections: sampled.sections,
		thickness: inputs.thickness,
		grade: sampled.maxGrade,
		length: sampled.length,
		rise: endPt[1] - s0.point[1],
		fromPort: `${spiral.key}/out`,
		toPort: port.key,
		capStart: 'none',
		capEnd: 'round'
	});
	reservations.reserveRun(run);
	target.runs.push(run);
	return true;
}

function nearestSectionForPort(
	sections: readonly Section[],
	port: Port,
	inputs: SkywaysInputs
): Section | null {
	let best: Section | null = null;
	let bestScore = Infinity;
	for (const s of sections) {
		const dy = Math.abs(s.point[1] - port.point[1]);
		const dist = Math.hypot(s.point[0] - port.point[0], s.point[2] - port.point[2]);
		if (dy > inputs.maxOutdoorRise || dist < limits.minDock || dist > limits.maxDock) continue;
		if (dy > Math.max(0.1, Math.max(0.15, dist - s.left - 0.04) * inputs.maxGrade * 0.9)) continue;
		const score = dist + dy * 12;
		if (facingCos(port.point, port.normal, s.point) >= 0.35 && score < bestScore)
			[bestScore, best] = [score, s];
	}
	return best;
}

function tryDockBridge(
	target: SpiralAttachTarget,
	spiral: SkywayRun,
	sec: Section,
	port: Port,
	unitKey: string
): boolean {
	const { inputs, reservations, world } = target;
	const key = `${spiral.key}-dock-${port.level}`;
	const [ux, uz] = unitXZ(port.point[0] - sec.point[0], port.point[2] - sec.point[2]);
	const r = sec.left + 0.04;
	const startY = Math.abs(sec.point[1] - port.point[1]) <= 0.1 ? port.point[1] : sec.point[1];
	const startPt = [sec.point[0] + ux * r, startY, sec.point[2] + uz * r] as const;
	const span = Math.hypot(port.point[0] - startPt[0], port.point[2] - startPt[2]);
	if (span < 0.15) return false;
	const half = Math.max(0.75, Math.min(inputs.width * 0.45, port.width * 0.5));
	const sampled = buildChordSections(
		{ point: startPt, dirXZ: [ux, uz], halfWidth: half },
		{ point: port.point, dirXZ: unitXZ(-port.normal[0], -port.normal[2]), halfWidth: half },
		{ step: Math.min(0.55, span * 0.5), minHandle: Math.min(0.6, span * 0.3) }
	);
	const opts = { thickness: inputs.thickness, headroom: inputs.headroom, endIgnoreUnit: unitKey };
	if (
		sampled.maxGrade > inputs.maxGrade + 1e-4 ||
		checkSectionsClear(world.clearance, sampled.sections, opts) ||
		reservations.checkClash(sampled.sections, inputs.clashGap, new Set([key, spiral.key]))
	)
		return false;
	commitDock(target, key, spiral.key, port, sampled, half, span);
	return true;
}

function commitDock(
	t: SpiralAttachTarget,
	key: string,
	spiralKey: string,
	port: Port,
	s: SampledRun,
	half: number,
	span: number
): void {
	const rise = port.point[1] - s.sections[0].point[1];
	const { thickness, headroom } = t.inputs;
	const run: SkywayRun = Object.freeze({
		key,
		child: t.child,
		kind: 'chord',
		sections: s.sections,
		thickness,
		grade: s.maxGrade,
		length: s.length,
		rise,
		fromPort: `${spiralKey}/out`,
		toPort: port.key,
		capStart: 'flat',
		capEnd: 'none'
	});
	t.reservations.reserveRun(run);
	t.runs.push(run);
	const flare = { key, child: t.child, thickness, headroom, flareOut: Math.min(0.65, span * 0.35) };
	const flares = buildFacadeFlarePatches(t.world.clearance, port, port.point[1], half, flare);
	for (const p of flares) t.reservations.reservePatch(p);
	t.patches.push(...flares);
	const r3 = (v: number) => Math.round(v * 1000) / 1000;
	t.reports.push(Object.freeze({ key, feasible: true, length: r3(s.length), rise: r3(rise) }));
}
