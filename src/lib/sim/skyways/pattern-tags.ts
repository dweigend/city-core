/**
 * Implements the 'tags' Skyways pattern: matches dry outward building ports via generic tag rules,
 * enforces stacked vertical separation (>= minVerticalGap floors), fits rounded sky-deck Pads
 * on tall towers, and emits internal vertical core markers.
 */

import type { CityUnit } from '../city/massing.ts';
import type { LinkReport, Port } from '../ports.ts';
import { buildChordSections, unitXZ } from './chord.ts';
import { checkSectionsClear } from './clearance.ts';
import { buildFacadeFlarePatches } from './patch.ts';
import type { SkywayWorldIndex } from './pattern-requests.ts';
import type { SkywayReservations } from './reservations.ts';
import {
	collectTagCandidates,
	type FittedSkyDeckPair,
	type TagCandidate,
	tryFitSkyDeckPair
} from './sky-deck.ts';
import type { SkywaysInputs } from './skyway-options.ts';
import type {
	SkywayCoreMarker,
	SkywayLayerPlan,
	SkywayPad,
	SkywayPatch,
	SkywayRun
} from './skyway-plan.ts';

interface TagContext {
	readonly world: SkywayWorldIndex;
	readonly child: string;
	readonly inputs: SkywaysInputs;
	readonly floorHeight: number;
	readonly reservations: SkywayReservations;
	readonly runs: SkywayRun[];
	readonly pads: SkywayPad[];
	readonly patches: SkywayPatch[];
	readonly cores: SkywayCoreMarker[];
	readonly reports: LinkReport[];
	readonly pairLevels: Map<string, number[]>;
	readonly coreUnits: Set<string>;
}

const stepMeters = 0.65;

/** Evaluates one 'tags' Skyways layer against shared port and 3D envelope reservations. */
export function buildTagsLayer(
	world: SkywayWorldIndex,
	child: string,
	revision: number,
	inputs: SkywaysInputs,
	floorHeight: number,
	reservations: SkywayReservations
): SkywayLayerPlan {
	const runs: SkywayRun[] = [];
	const pads: SkywayPad[] = [];
	const patches: SkywayPatch[] = [];
	const cores: SkywayCoreMarker[] = [];
	const reports: LinkReport[] = [];
	const ctx: TagContext = {
		world,
		child,
		inputs,
		floorHeight,
		reservations,
		runs,
		pads,
		patches,
		cores,
		reports,
		pairLevels: new Map(),
		coreUnits: new Set()
	};
	for (const cand of collectTagCandidates(world, inputs)) {
		if (runs.length >= inputs.maxLinks) break;
		tryCommitCandidate(ctx, cand);
	}
	return Object.freeze({
		key: child,
		pattern: inputs.pattern,
		revision,
		runs: Object.freeze(runs),
		pads: Object.freeze(pads),
		patches: Object.freeze(patches),
		cores: Object.freeze(cores),
		reports: Object.freeze(reports)
	});
}

function tryCommitCandidate(ctx: TagContext, cand: TagCandidate): void {
	const { a, b, pairKey, span } = cand;
	if (ctx.reservations.occupiedPorts.has(a.key) || ctx.reservations.occupiedPorts.has(b.key))
		return;
	const levels = ctx.pairLevels.get(pairKey) ?? [];
	const midLevel = (a.level + b.level) * 0.5;
	if (levels.some((lv) => Math.abs(lv - midLevel) < ctx.inputs.minVerticalGap)) return;
	const key = `${ctx.child}-tag-${ctx.runs.length}`;
	const half = ctx.inputs.width * 0.5;
	const decks = tryFitSkyDeckPair(ctx.world, a, b, span, ctx.inputs, key, ctx.child);
	const sampled = sampleBridge(a, b, decks, half);
	if (sampled.maxGrade > ctx.inputs.maxGrade + 1e-4 || sampled.minRadius <= half * 1.05) return;
	const hit = checkSectionsClear(ctx.world.clearance, sampled.sections, {
		thickness: ctx.inputs.thickness,
		headroom: ctx.inputs.headroom,
		startIgnoreUnit: decks ? undefined : a.unit,
		endIgnoreUnit: decks ? undefined : b.unit
	});
	const gap = Math.max(ctx.inputs.clashGap, ctx.floorHeight * 0.9);
	if (hit || ctx.reservations.checkClash(sampled.sections, gap, key)) return;
	commitLink(ctx, key, cand, sampled, decks, levels, midLevel);
}

function sampleBridge(a: Port, b: Port, decks: FittedSkyDeckPair | undefined, half: number) {
	const startDir = decks ? decks.deckA.exitDirXZ : unitXZ(a.normal[0], a.normal[2]);
	const endDir = decks
		? ([-decks.deckB.exitDirXZ[0], -decks.deckB.exitDirXZ[1]] as const)
		: unitXZ(-b.normal[0], -b.normal[2]);
	return buildChordSections(
		{ point: decks ? decks.deckA.exitPoint : a.point, dirXZ: startDir, halfWidth: half },
		{ point: decks ? decks.deckB.exitPoint : b.point, dirXZ: endDir, halfWidth: half },
		{ step: stepMeters }
	);
}

function commitLink(
	ctx: TagContext,
	key: string,
	cand: TagCandidate,
	sampled: ReturnType<typeof buildChordSections>,
	decks: FittedSkyDeckPair | undefined,
	levels: number[],
	midLevel: number
): void {
	const rise = cand.b.point[1] - cand.a.point[1];
	const run: SkywayRun = Object.freeze({
		key,
		child: ctx.child,
		kind: 'chord',
		sections: sampled.sections,
		thickness: ctx.inputs.thickness,
		grade: sampled.maxGrade,
		length: sampled.length,
		rise,
		fromPort: cand.a.key,
		toPort: cand.b.key
	});
	ctx.reservations.reserveRun(run);
	ctx.runs.push(run);
	attachEnds(ctx, key, cand, decks);
	levels.push(midLevel);
	ctx.pairLevels.set(cand.pairKey, levels);
	recordCore(ctx, ctx.world.unitByKey.get(cand.a.unit), key);
	recordCore(ctx, ctx.world.unitByKey.get(cand.b.unit), key);
	const r3 = (n: number) => Math.round(n * 1000) / 1000;
	ctx.reports.push(
		Object.freeze({ key, feasible: true, length: r3(sampled.length), rise: r3(rise) })
	);
}

function attachEnds(
	ctx: TagContext,
	key: string,
	cand: TagCandidate,
	decks: FittedSkyDeckPair | undefined
): void {
	if (decks) {
		for (const pad of [decks.deckA.pad, decks.deckB.pad]) ctx.reservations.reservePad(pad);
		ctx.pads.push(decks.deckA.pad, decks.deckB.pad);
		return;
	}
	const { thickness, headroom, width } = ctx.inputs;
	for (const [port, tag] of [
		[cand.a, 'a'],
		[cand.b, 'b']
	] as const) {
		const flares = buildFacadeFlarePatches(ctx.world.clearance, port, port.point[1], width * 0.5, {
			key: `${key}:${tag}`,
			child: ctx.child,
			thickness,
			headroom
		});
		for (const patch of flares) ctx.reservations.reservePatch(patch);
		ctx.patches.push(...flares);
	}
}

function recordCore(ctx: TagContext, unit: CityUnit | undefined, key: string): void {
	if (!unit || unit.floors < 5 || ctx.coreUnits.has(unit.key)) return;
	ctx.coreUnits.add(unit.key);
	const { coreCenter: center, coreRadius: radius, highGroundY: bottomY, topY } = unit;
	ctx.cores.push(
		Object.freeze({
			key: `${key}:core-${unit.key}`,
			child: ctx.child,
			unit: unit.key,
			center,
			radius,
			bottomY,
			topY
		})
	);
}
