/**
 * Implements the 'spine' Skyways pattern: lifts one smooth dry street corridor per landmass into an
 * elevated promenade with grounded ramps (<= maxGrade) and flared building shortcuts.
 */

import type { Section, Vec2 } from '../ports.ts';
import { sampleGround } from '../terrain/waterline.ts';
import { checkSectionsClear } from './clearance.ts';
import type { SkywayWorldIndex } from './pattern-requests.ts';
import type { SkywayReservations } from './reservations.ts';
import type { SkywaysInputs } from './skyway-options.ts';
import type { SkywayLayerPlan, SkywayRun, SkywayUpstream } from './skyway-plan.ts';
import {
	findSpineCorridors,
	groupLandEdges,
	resampleSpineXZ,
	type SpineStation
} from './spine-corridor.ts';
import {
	buildProfileSections,
	buildSpineRamp,
	longestSpan,
	makeSpineRun,
	reindexSections,
	trimClearSpineXZ
} from './spine-profile.ts';
import { connectSpineShortcuts, type SpineShortcutTarget } from './spine-shortcuts.ts';

interface SpineAssembly {
	readonly elevated: SkywayRun;
	readonly ramps: readonly SkywayRun[];
}

interface SpineBuildContext {
	readonly world: SkywayWorldIndex;
	readonly upstream: SkywayUpstream;
	readonly child: string;
	readonly inputs: SkywaysInputs;
	readonly reservations: SkywayReservations;
}

const minElevatedLen = 12;

/** Evaluates one 'spine' layer: one grounded-ramp elevated spine per dry landmass plus shortcuts. */
export function buildSpineLayer(
	world: SkywayWorldIndex,
	upstream: SkywayUpstream,
	child: string,
	revision: number,
	inputs: SkywaysInputs,
	reservations: SkywayReservations
): SkywayLayerPlan {
	const target: SpineShortcutTarget = {
		world,
		child,
		inputs,
		reservations,
		runs: [],
		patches: [],
		cores: [],
		reports: [],
		coredUnits: new Set()
	};
	const ctx: SpineBuildContext = { world, upstream, child, inputs, reservations };
	for (const [land, edges] of groupLandEdges(
		upstream.pathPlan,
		upstream.surface,
		inputs.width + 0.15
	)) {
		const corridors = findSpineCorridors(edges, upstream.pathPlan, upstream.surface);
		const assembly = fitLandSpine(ctx, land, corridors);
		if (!assembly) continue;
		commitSpineAssembly(assembly, target);
		connectSpineShortcuts(target, assembly.elevated, land);
	}
	return Object.freeze({
		key: child,
		pattern: inputs.pattern,
		revision,
		runs: Object.freeze(target.runs),
		pads: Object.freeze([]),
		patches: Object.freeze(target.patches),
		cores: Object.freeze(target.cores),
		reports: Object.freeze(target.reports)
	});
}

function fitLandSpine(
	ctx: SpineBuildContext,
	land: number,
	corridors: readonly (readonly Vec2[])[]
): SpineAssembly | null {
	const key = `${ctx.child}:spine-l${land}`;
	let best: SpineAssembly | null = null;
	for (const raw of corridors) {
		const built = tryCorridor(ctx, key, raw);
		if (built && (!best || built.elevated.length > best.elevated.length)) best = built;
	}
	return best;
}

function tryCorridor(
	ctx: SpineBuildContext,
	key: string,
	raw: readonly Vec2[]
): SpineAssembly | null {
	const plan = trimClearSpineXZ(
		ctx.world.clearance,
		ctx.upstream.surface,
		resampleSpineXZ(raw),
		ctx.inputs
	);
	if (plan.length < 6) return null;
	const groundY = plan.map((p) => sampleGround(ctx.upstream.surface, p.xz).height);
	const low = [...groundY].sort((a, b) => a - b)[Math.floor(groundY.length * 0.15)];
	const fh = ctx.upstream.floorHeight;
	const minClear = low + ctx.inputs.headroom + ctx.inputs.thickness + 0.12;
	const snapped = Math.ceil(minClear / fh) * fh;
	const levels = [
		Math.max(Math.round((low + ctx.inputs.spineLevel * fh) / fh) * fh, snapped),
		snapped,
		snapped + fh,
		minClear
	];
	for (const deckY of levels) {
		const built = buildAtDeckY(ctx, key, plan, groundY, deckY);
		if (built) return built;
	}
	return null;
}

function buildAtDeckY(
	ctx: SpineBuildContext,
	key: string,
	plan: readonly SpineStation[],
	groundY: readonly number[],
	deckY: number
): SpineAssembly | null {
	const { inputs } = ctx;
	const sub = longestSpan(
		plan.length,
		(i) => groundY[i] + inputs.thickness <= deckY + 0.05,
		(a, b) => plan[b].at - plan[a].at
	);
	if (!sub || sub[1] - sub[0] < 5) return null;
	const base = plan[sub[0]].at;
	const subPlan = plan.slice(sub[0], sub[1] + 1).map((s) => ({ ...s, at: s.at - base }));
	const half = Math.max(1.2, inputs.width * 0.5);
	const all = buildProfileSections(
		subPlan,
		groundY.slice(sub[0], sub[1] + 1),
		deckY,
		inputs.thickness,
		inputs.maxGrade,
		half
	);
	if (all.length < 6) return null;
	const elev = findElevatedRange(ctx, all);
	return elev ? verifyAndPack(ctx, key, all, elev[0], elev[1]) : null;
}

function findElevatedRange(
	ctx: SpineBuildContext,
	all: readonly Section[]
): readonly [number, number] | null {
	const opts = { thickness: ctx.inputs.thickness, headroom: ctx.inputs.headroom };
	const segs = longestSpan(
		all.length - 1,
		(i) => !checkSectionsClear(ctx.world.clearance, [all[i], all[i + 1]], opts),
		(a, b) => all[b + 1].at - all[a].at
	);
	return segs && all[segs[1] + 1].at - all[segs[0]].at >= minElevatedLen
		? [segs[0], segs[1] + 1]
		: null;
}

function verifyAndPack(
	ctx: SpineBuildContext,
	key: string,
	all: readonly Section[],
	eStart: number,
	eEnd: number
): SpineAssembly | null {
	const { world, child, inputs, reservations } = ctx;
	const elevSlice = reindexSections(all.slice(eStart, eEnd + 1));
	if (reservations.checkClash(elevSlice, inputs.clashGap, key)) return null;
	const base = { clearance: world.clearance, reservations, child, spineKey: key, inputs };
	const r0 = buildSpineRamp({
		...base,
		key: `${key}-r0`,
		slice: all.slice(0, eStart + 1),
		toSpine: true
	});
	const r1 = buildSpineRamp({ ...base, key: `${key}-r1`, slice: all.slice(eEnd), toSpine: false });
	if ((eStart > 0 && !r0) || (eEnd < all.length - 1 && !r1)) return null;
	const ramps = [r0, r1].filter((r): r is SkywayRun => Boolean(r));
	const cap0 = r0 ? 'none' : 'round';
	const cap1 = r1 ? 'none' : 'round';
	return {
		elevated: makeSpineRun(child, key, 'spine', elevSlice, inputs.thickness, cap0, cap1),
		ramps
	};
}

function commitSpineAssembly(assembly: SpineAssembly, target: SpineShortcutTarget): void {
	const { elevated, ramps } = assembly;
	target.reservations.reserveRun(elevated);
	target.runs.push(elevated);
	const length = Math.round(elevated.length * 1000) / 1000;
	const rise = Math.round(elevated.rise * 1000) / 1000;
	target.reports.push(Object.freeze({ key: elevated.key, feasible: true, length, rise }));
	for (const ramp of ramps) target.reservations.reserveRun(ramp);
	target.runs.push(...ramps);
}
