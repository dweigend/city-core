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

type SpineAssembly = { readonly elevated: SkywayRun; readonly ramps: readonly SkywayRun[] };
type SpineBuildContext = SpineShortcutTarget & { readonly upstream: SkywayUpstream };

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
	const ctx: SpineBuildContext = {
		world,
		upstream,
		child,
		inputs,
		reservations,
		runs: [],
		patches: [],
		cores: [],
		reports: [],
		coredUnits: new Set()
	};
	const byLand = groupLandEdges(upstream.pathPlan, upstream.surface, inputs.width + 0.15);
	for (const [land, edges] of byLand) {
		const corrs = findSpineCorridors(edges, upstream.pathPlan, upstream.surface);
		const staged = fitLandSpine(ctx, land, corrs);
		if (!staged) continue;
		ctx.reservations.copyFrom(staged.reservations);
		ctx.runs.push(...staged.runs);
		ctx.patches.push(...staged.patches);
		ctx.cores.push(...staged.cores);
		ctx.reports.push(...staged.reports);
	}
	return Object.freeze({
		key: child,
		pattern: inputs.pattern,
		revision,
		runs: Object.freeze(ctx.runs),
		pads: Object.freeze([]),
		patches: Object.freeze(ctx.patches),
		cores: Object.freeze(ctx.cores),
		reports: Object.freeze(ctx.reports)
	});
}

function fitLandSpine(
	ctx: SpineBuildContext,
	land: number,
	corridors: readonly (readonly Vec2[])[]
): SpineShortcutTarget | null {
	const key = `${ctx.child}:spine-l${land}`;
	let best: { readonly staged: SpineShortcutTarget; readonly score: number } | null = null;
	for (const raw of corridors) {
		const built = tryCorridor(ctx, key, raw);
		const staged = built && stageLandSpine(built, ctx, land);
		if (!built || !staged) continue;
		const score = (staged.runs.length - 1 - built.ramps.length) * 40 + built.elevated.length;
		if (!best || score > best.score) best = { staged, score };
	}
	return best?.staged ?? null;
}

function tryCorridor(
	ctx: SpineBuildContext,
	key: string,
	raw: readonly Vec2[]
): SpineAssembly | null {
	const { clearance } = ctx.world;
	const { surface, floorHeight: fh } = ctx.upstream;
	const plan = trimClearSpineXZ(clearance, surface, resampleSpineXZ(raw), ctx.inputs);
	if (plan.length < 6) return null;
	const groundY = plan.map((p) => sampleGround(surface, p.xz).height);
	const low = [...groundY].sort((a, b) => a - b)[Math.floor(groundY.length * 0.15)];
	const minClear = low + ctx.inputs.headroom + ctx.inputs.thickness + 0.12;
	const snapped = Math.ceil(minClear / fh) * fh;
	const pref = Math.max(Math.round((low + ctx.inputs.spineLevel * fh) / fh) * fh, snapped);
	for (const deckY of [pref, snapped, snapped + fh, minClear]) {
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
	const opts = { thickness: inputs.thickness, headroom: inputs.headroom };
	const segs = longestSpan(
		all.length - 1,
		(i) => !checkSectionsClear(ctx.world.clearance, [all[i], all[i + 1]], opts),
		(a, b) => all[b + 1].at - all[a].at
	);
	return segs && all[segs[1] + 1].at - all[segs[0]].at >= minElevatedLen
		? verifyAndPack(ctx, key, all, segs[0], segs[1] + 1)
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
	const [c0, c1] = [r0 ? 'none' : 'round', r1 ? 'none' : 'round'] as const;
	return {
		elevated: makeSpineRun(child, key, 'spine', elevSlice, inputs.thickness, c0, c1),
		ramps
	};
}

function stageLandSpine(
	{ elevated, ramps }: SpineAssembly,
	target: SpineShortcutTarget,
	land: number
): SpineShortcutTarget | null {
	const r3 = (v: number) => Math.round(v * 1000) / 1000;
	const staged: SpineShortcutTarget = {
		...target,
		reservations: target.reservations.clone(),
		runs: [elevated, ...ramps],
		patches: [],
		cores: [],
		reports: [
			Object.freeze({
				key: elevated.key,
				feasible: true,
				length: r3(elevated.length),
				rise: r3(elevated.rise)
			})
		],
		coredUnits: new Set(target.coredUnits)
	};
	for (const run of staged.runs) staged.reservations.reserveRun(run);
	const baseRuns = staged.runs.length;
	connectSpineShortcuts(staged, elevated, land);
	return staged.runs.length > baseRuns ? staged : null;
}
