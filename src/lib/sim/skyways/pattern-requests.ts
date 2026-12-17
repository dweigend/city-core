/**
 * Implements the 'requests' Skyways pattern: routes explicit LinkRequest[] in deterministic order
 * against shared port and 3D envelope reservations, emitting Runs, flare Patches, Cores, and Reports.
 */

import type { CityUnit } from '../city/massing.ts';
import type { LinkReason, LinkReport, LinkRequest, Port } from '../ports.ts';
import { fitPortAdapter } from './adapter.ts';
import { buildChordSections, facingCos, unitXZ } from './chord.ts';
import { type ClearanceWorld, checkSectionsClear } from './clearance.ts';
import { buildFacadeFlarePatches } from './patch.ts';
import type { SkywayReservations } from './reservations.ts';
import type { SkywaysInputs } from './skyway-options.ts';
import type { SkywayCoreMarker, SkywayLayerPlan, SkywayPatch, SkywayRun } from './skyway-plan.ts';

/** Lookup maps shared across all sibling layers during one planning pass. */
export interface SkywayWorldIndex {
	readonly clearance: ClearanceWorld;
	readonly portByKey: ReadonlyMap<string, Port>;
	readonly unitByKey: ReadonlyMap<string, CityUnit>;
}

interface RouteContext {
	readonly world: SkywayWorldIndex;
	readonly child: string;
	readonly inputs: SkywaysInputs;
	readonly reservations: SkywayReservations;
	readonly runs: SkywayRun[];
	readonly patches: SkywayPatch[];
	readonly cores: SkywayCoreMarker[];
	readonly coreUnits: Set<string>;
}

const limits = { minFacing: 0.2, step: 0.6, flareAlong: 1.45, flareOut: 1.15 } as const;

/** Evaluates one layer's requests in order, mutating shared reservations for built links. */
export function buildRequestsLayer(
	world: SkywayWorldIndex,
	child: string,
	revision: number,
	inputs: SkywaysInputs,
	reservations: SkywayReservations
): SkywayLayerPlan {
	const runs: SkywayRun[] = [];
	const patches: SkywayPatch[] = [];
	const cores: SkywayCoreMarker[] = [];
	const ctx: RouteContext = {
		world,
		child,
		inputs,
		reservations,
		runs,
		patches,
		cores,
		coreUnits: new Set()
	};
	const reports = inputs.requests.map((request) => routeRequest(ctx, request));
	return Object.freeze({
		key: child,
		pattern: inputs.pattern,
		revision,
		runs: Object.freeze(runs),
		pads: Object.freeze([]),
		patches: Object.freeze(patches),
		cores: Object.freeze(cores),
		reports: Object.freeze(reports)
	});
}

function routeRequest(ctx: RouteContext, req: LinkRequest): LinkReport {
	const from = ctx.world.portByKey.get(req.from);
	const to = ctx.world.portByKey.get(req.to);
	if (!from || !to) return Object.freeze({ key: req.key, feasible: false, reason: 'unknown-port' });
	const occupied = ctx.reservations.occupiedPorts;
	if (occupied.has(from.key) || occupied.has(to.key))
		return Object.freeze({ key: req.key, feasible: false, reason: 'port-busy' });
	const outcome =
		req.strategy === 'adapter' ? routeAdapter(ctx, req, from, to) : routeChord(ctx, req, from, to);
	const isProbe = req.strategy === 'probe';
	if ('reason' in outcome) {
		if (!isProbe && outcome.reason === 'needs-core') {
			addCoreMarker(ctx, req.key, from.unit);
			addCoreMarker(ctx, req.key, to.unit);
		}
		return Object.freeze({ key: req.key, feasible: false, reason: outcome.reason });
	}
	if (!isProbe) {
		ctx.reservations.reserveRun(outcome.run);
		ctx.runs.push(outcome.run);
		for (const patch of outcome.patches) ctx.reservations.reservePatch(patch);
		ctx.patches.push(...outcome.patches);
	}
	const length = Math.round(outcome.run.length * 1000) / 1000;
	const rise = Math.round(outcome.run.rise * 1000) / 1000;
	return Object.freeze({ key: req.key, feasible: true, length, rise });
}

function routeChord(ctx: RouteContext, req: LinkRequest, from: Port, to: Port) {
	const invalid = validateEndpoints(from, to, ctx.inputs);
	if (invalid) return { reason: invalid };
	const half = (req.width ?? ctx.inputs.width) * 0.5;
	const sampled = buildChordSections(
		{ point: from.point, dirXZ: unitXZ(from.normal[0], from.normal[2]), halfWidth: half },
		{ point: to.point, dirXZ: unitXZ(-to.normal[0], -to.normal[2]), halfWidth: half },
		{ step: limits.step }
	);
	const rise = to.point[1] - from.point[1];
	const hit = checkChord(ctx, sampled, half, rise, from, to, req.key);
	if (hit) return { reason: hit };
	const run: SkywayRun = Object.freeze({
		key: req.key,
		child: ctx.child,
		kind: 'chord',
		sections: sampled.sections,
		thickness: ctx.inputs.thickness,
		grade: sampled.maxGrade,
		length: sampled.length,
		rise,
		fromPort: from.key,
		toPort: to.key
	});
	return { run, patches: collectFlares(ctx, from, to, half, req.key) };
}

function checkChord(
	ctx: RouteContext,
	sampled: ReturnType<typeof buildChordSections>,
	half: number,
	rise: number,
	from: Port,
	to: Port,
	key: string
): LinkReason | null {
	const { inputs, world, reservations } = ctx;
	if (sampled.maxGrade > inputs.maxGrade + 1e-4)
		return Math.abs(rise) > inputs.maxOutdoorRise ? 'needs-core' : 'grade';
	if (sampled.minRadius <= half * 1.05) return 'building';
	return (
		checkSectionsClear(world.clearance, sampled.sections, {
			thickness: inputs.thickness,
			headroom: inputs.headroom,
			allowGroundTouch: from.kind === 'ground' || to.kind === 'ground',
			startIgnoreUnit: from.unit,
			endIgnoreUnit: to.unit
		}) ?? reservations.checkClash(sampled.sections, inputs.clashGap, key)
	);
}

function routeAdapter(ctx: RouteContext, req: LinkRequest, from: Port, to: Port) {
	if (from.landmass !== to.landmass) return { reason: 'water' as const };
	const reach = Math.max(1.2, Math.hypot(to.point[0] - from.point[0], to.point[2] - from.point[2]));
	const fit = fitPortAdapter(ctx.world.clearance, from, to.point[1], {
		...ctx.inputs,
		key: req.key,
		child: ctx.child,
		width: req.width ?? ctx.inputs.width,
		reach
	});
	if (!fit.feasible) return { reason: fit.reason };
	const clash = ctx.reservations.checkClash(fit.run.sections, ctx.inputs.clashGap, req.key);
	return clash ? { reason: clash } : { run: fit.run, patches: fit.patches };
}

function validateEndpoints(from: Port, to: Port, inputs: SkywaysInputs): LinkReason | null {
	if (from.kind === 'core' || to.kind === 'core') return 'needs-core';
	if (from.landmass !== to.landmass) return 'water';
	if (from.unit === to.unit)
		return Math.abs(to.point[1] - from.point[1]) > inputs.maxOutdoorRise ? 'needs-core' : 'span';
	const span = Math.hypot(to.point[0] - from.point[0], to.point[2] - from.point[2]);
	if (span < inputs.minSpan || span > inputs.maxSpan) return 'span';
	return facingCos(from.point, from.normal, to.point) < limits.minFacing ||
		facingCos(to.point, to.normal, from.point) < limits.minFacing
		? 'building'
		: null;
}

function collectFlares(
	ctx: RouteContext,
	from: Port,
	to: Port,
	half: number,
	key: string
): SkywayPatch[] {
	const { thickness, headroom } = ctx.inputs;
	return [from, to].flatMap((port, i) =>
		port.kind === 'ground'
			? []
			: buildFacadeFlarePatches(ctx.world.clearance, port, port.point[1], half, {
					key: `${key}:${i === 0 ? 'a' : 'b'}`,
					child: ctx.child,
					thickness,
					headroom,
					flareAlong: limits.flareAlong,
					flareOut: limits.flareOut
				})
	);
}

function addCoreMarker(ctx: RouteContext, key: string, unitKey: string): void {
	if (ctx.coreUnits.has(unitKey)) return;
	const unit = ctx.world.unitByKey.get(unitKey);
	if (!unit || unit.floors < 4) return;
	ctx.coreUnits.add(unitKey);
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
