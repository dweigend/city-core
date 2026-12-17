/**
 * Connects elevated spine flanks to nearby building ports with flared curved shortcuts.
 * Steep vertical offsets beyond maxOutdoorRise emit internal SkywayCoreMarker entries ('needs-core').
 */

import type { CityUnit } from '../city/massing.ts';
import type { LinkReport, Port, Vec3 } from '../ports.ts';
import { buildChordSections, facingCos, type SampledRun, unitXZ } from './chord.ts';
import { checkSectionsClear } from './clearance.ts';
import { buildFacadeFlarePatches } from './patch.ts';
import type { SkywayWorldIndex } from './pattern-requests.ts';
import type { SkywayReservations } from './reservations.ts';
import type { SkywaysInputs } from './skyway-options.ts';
import type { SkywayCoreMarker, SkywayPatch, SkywayRun } from './skyway-plan.ts';

/** Mutable layer collector passed from pattern-spine into shortcut fitting. */
export interface SpineShortcutTarget {
	readonly world: SkywayWorldIndex;
	readonly child: string;
	readonly inputs: SkywaysInputs;
	readonly reservations: SkywayReservations;
	readonly runs: SkywayRun[];
	readonly patches: SkywayPatch[];
	readonly cores: SkywayCoreMarker[];
	readonly reports: LinkReport[];
	readonly coredUnits: Set<string>;
}

interface SpineFlank {
	readonly runKey: string;
	readonly point: Vec3;
	readonly normal: Vec3;
}

interface ShortcutPair {
	readonly flank: SpineFlank;
	readonly port: Port;
	readonly unit: CityUnit;
	readonly score: number;
}

const limits = { flankSpacing: 5, flankGap: 0.04, minSpan: 1.2, maxReach: 38 } as const;

/** Connects nearby multi-story buildings on one landmass to flank sockets along an elevated spine. */
export function connectSpineShortcuts(
	target: SpineShortcutTarget,
	spine: SkywayRun,
	landmass: number
): void {
	const flanks = sampleSpineFlanks(spine);
	if (!flanks.length) return;
	const units = target.world.clearance.units
		.filter((u) => u.landmass === landmass)
		.sort((a, b) => a.key.localeCompare(b.key));
	let linked = 0;
	for (const unit of units) {
		if (linked >= target.inputs.maxLinks) break;
		if (connectUnit(target, unit, flanks)) linked++;
	}
}

function connectUnit(
	target: SpineShortcutTarget,
	unit: CityUnit,
	flanks: readonly SpineFlank[]
): boolean {
	const candidates = rankUnitPairs(target, unit, flanks);
	const level = candidates.filter(
		(p) => Math.abs(p.port.point[1] - p.flank.point[1]) <= target.inputs.maxOutdoorRise + 1e-4
	);
	if (!level.length && candidates.length) {
		emitCoreReport(target, `${target.child}:sc-${unit.key}`, unit);
		return false;
	}
	return level.some((pair) => tryBuildShortcut(target, pair));
}

function sampleSpineFlanks(spine: SkywayRun): SpineFlank[] {
	const flanks: SpineFlank[] = [];
	let nextAt = 3;
	for (const s of spine.sections) {
		if (s.at < nextAt || s.at > spine.length - 3) continue;
		nextAt = s.at + limits.flankSpacing;
		const [nx, nz] = s.normal;
		const [r, l] = [s.right + limits.flankGap, s.left + limits.flankGap];
		const [x, y, z] = s.point;
		flanks.push(
			{ runKey: spine.key, point: [x + nx * r, y, z + nz * r], normal: [nx, 0, nz] },
			{ runKey: spine.key, point: [x - nx * l, y, z - nz * l], normal: [-nx, 0, -nz] }
		);
	}
	return flanks;
}

function rankUnitPairs(
	target: SpineShortcutTarget,
	unit: CityUnit,
	flanks: readonly SpineFlank[]
): ShortcutPair[] {
	const ports = [...target.world.portByKey.values()].filter(
		(p) => p.unit === unit.key && p.kind !== 'core' && p.kind !== 'ground'
	);
	const maxDist = Math.min(target.inputs.maxSpan, limits.maxReach);
	const list = ports.flatMap((port) =>
		flanks.flatMap((flank) => {
			const score = scorePair(flank, port, maxDist, target.inputs);
			return score === null ? [] : [{ flank, port, unit, score }];
		})
	);
	return list.sort((a, b) => a.score - b.score).slice(0, 8);
}

function scorePair(
	flank: SpineFlank,
	port: Port,
	maxDist: number,
	inputs: SkywaysInputs
): number | null {
	const span = Math.hypot(port.point[0] - flank.point[0], port.point[2] - flank.point[2]);
	if (span < limits.minSpan || span > maxDist) return null;
	const c1 = facingCos(flank.point, flank.normal, port.point);
	const c2 = facingCos(port.point, port.normal, flank.point);
	if (c1 < -0.25 || c2 < 0.2) return null;
	const dy = Math.abs(port.point[1] - flank.point[1]);
	const align = (2 - c1 - c2) * 5;
	if (dy <= inputs.maxOutdoorRise)
		return (1.55 * dy) / span > inputs.maxGrade ? null : span + dy * 4 + align;
	return 1000 + span + dy * 4 + align;
}

function tryBuildShortcut(target: SpineShortcutTarget, pair: ShortcutPair): boolean {
	const { flank, port, unit } = pair;
	const { inputs, reservations, world } = target;
	const key = `${target.child}:sc-${unit.key}`;
	const half = Math.max(0.75, Math.min(inputs.width * 0.45, port.width * 0.5));
	const span = Math.hypot(port.point[0] - flank.point[0], port.point[2] - flank.point[2]);
	const f = { flareWidth: half + 0.35, flareLength: Math.min(1.6, span * 0.4), halfWidth: half };
	const sampled = buildChordSections(
		{ ...f, point: flank.point, dirXZ: unitXZ(flank.normal[0], flank.normal[2]) },
		{ ...f, point: port.point, dirXZ: unitXZ(-port.normal[0], -port.normal[2]) },
		{ minHandle: Math.min(0.9, span * 0.32) }
	);
	if (sampled.maxGrade > inputs.maxGrade + 1e-4) return false;
	const opts = { thickness: inputs.thickness, headroom: inputs.headroom, endIgnoreUnit: unit.key };
	if (checkSectionsClear(world.clearance, sampled.sections, opts)) return false;
	if (reservations.checkClash(sampled.sections, inputs.clashGap, new Set([key, flank.runKey])))
		return false;
	commitShortcut(target, key, pair, sampled, half, span);
	return true;
}

function commitShortcut(
	t: SpineShortcutTarget,
	key: string,
	pair: ShortcutPair,
	s: SampledRun,
	half: number,
	span: number
): void {
	const rise = pair.port.point[1] - pair.flank.point[1];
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
		fromPort: `${pair.flank.runKey}/out`,
		toPort: pair.port.key,
		capStart: 'flat',
		capEnd: 'none'
	});
	t.reservations.reserveRun(run);
	t.runs.push(run);
	const flareOut = Math.min(0.75, span * 0.35);
	const flares = buildFacadeFlarePatches(t.world.clearance, pair.port, pair.port.point[1], half, {
		key,
		child: t.child,
		thickness,
		headroom,
		flareOut
	});
	for (const p of flares) t.reservations.reservePatch(p);
	t.patches.push(...flares);
	const r3 = (v: number) => Math.round(v * 1000) / 1000;
	t.reports.push(Object.freeze({ key, feasible: true, length: r3(s.length), rise: r3(rise) }));
}

function emitCoreReport(target: SpineShortcutTarget, key: string, unit: CityUnit): void {
	if (unit.floors >= 5 && !target.coredUnits.has(unit.key)) {
		target.coredUnits.add(unit.key);
		target.cores.push(
			Object.freeze({
				key: `${target.child}:core-${unit.key}`,
				child: target.child,
				unit: unit.key,
				center: unit.coreCenter,
				radius: unit.coreRadius,
				bottomY: unit.highGroundY,
				topY: unit.topY
			})
		);
	}
	target.reports.push(Object.freeze({ key, feasible: false, reason: 'needs-core' }));
}
