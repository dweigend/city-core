/**
 * Full-plan clearance and inter-skyway clash auditor behind `skyways.audit()`.
 * Verifies every emitted Run, Pad, and Patch using the exact same SAT rules as routing.
 */

import type { LinkReason } from '../ports.ts';
import { checkPatchClear, checkPolygonClear, checkSectionsClear } from './clearance.ts';
import type { ClearanceWorld } from './clearance-world.ts';
import { SkywayReservations } from './reservations.ts';
import type { SkywayMetrics } from './skyway-options.ts';
import type { SkywayLayerPlan, SkywayPlan, SkywayRun } from './skyway-plan.ts';

/** Violations found by `skyways.audit()`. A sound plan has zero everywhere. */
export interface SkywayAudit {
	readonly waterHits: number;
	readonly buildingHits: number;
	readonly terrainHits: number;
	readonly streetHits: number;
	readonly clashes: number;
}

interface MutableAudit {
	waterHits: number;
	buildingHits: number;
	terrainHits: number;
	streetHits: number;
	clashes: number;
}

/** One built layer with the metrics it was routed by. */
export interface RoutedLayer {
	readonly layer: SkywayLayerPlan;
	readonly inputs: Pick<SkywayMetrics, 'headroom' | 'clashGap'>;
}

/** Audits every emitted Run, Pad and Patch with the routing rules. Without a world nothing is built. */
export function auditLayers(
	world: ClearanceWorld | undefined,
	routed: readonly RoutedLayer[]
): SkywayAudit {
	const counts: MutableAudit = {
		waterHits: 0,
		buildingHits: 0,
		terrainHits: 0,
		streetHits: 0,
		clashes: 0
	};
	if (!world) return counts;
	const seen = new SkywayReservations();
	for (const entry of routed) auditLayer(world, entry, seen, counts);
	return Object.freeze(counts);
}

/**
 * Audits a plan in a separately built world, with one set of metrics for all layers.
 * @deprecated Use `skyways.audit()`, which checks each layer with its own metrics.
 */
export function auditSkywayPlan(
	world: ClearanceWorld,
	{ layers }: SkywayPlan,
	headroom: number,
	clashGap: number
): SkywayAudit {
	const inputs = { headroom, clashGap };
	return auditLayers(
		world,
		layers.map((layer) => ({ layer, inputs }))
	);
}

function auditLayer(
	world: ClearanceWorld,
	{ layer, inputs: { headroom, clashGap } }: RoutedLayer,
	seen: SkywayReservations,
	counts: MutableAudit
): void {
	for (const run of layer.runs) {
		const hit = checkSectionsClear(world, run.sections, {
			thickness: run.thickness,
			headroom,
			allowGroundTouch: run.kind === 'adapter',
			startIgnoreUnit: unitOf(run.fromPort),
			endIgnoreUnit: unitOf(run.toPort)
		});
		recordHit(counts, hit);
		const ignore = new Set<string>([run.key]);
		if (run.fromPort?.endsWith('/out')) ignore.add(run.fromPort.slice(0, -4));
		if (run.toPort?.endsWith('/out')) ignore.add(run.toPort.slice(0, -4));
		if (seen.checkClash(run.sections, clashGap, ignore)) counts.clashes++;
		seen.reserveRun(run);
	}
	for (const pad of layer.pads) {
		const hit = checkPolygonClear(world, pad.outer, pad.y - pad.thickness, pad.y + headroom, {
			thickness: pad.thickness,
			headroom
		});
		recordHit(counts, hit);
	}
	for (const patch of layer.patches) {
		const hit = checkPatchClear(world, patch.grid, {
			thickness: patch.thickness,
			headroom,
			ignoreUnits: ownerIgnore(patch.key, layer.runs)
		});
		recordHit(counts, hit);
	}
}

function recordHit(counts: MutableAudit, hit: LinkReason | null): void {
	if (hit === 'water') counts.waterHits++;
	else if (hit === 'building') counts.buildingHits++;
	else if (hit === 'terrain') counts.terrainHits++;
	else if (hit === 'street-clearance') counts.streetHits++;
}

function unitOf(portKey: string | undefined): string | undefined {
	return portKey ? portKey.slice(0, portKey.lastIndexOf('/')) : undefined;
}

function ownerIgnore(key: string, runs: readonly SkywayRun[]): ReadonlySet<string> | undefined {
	const run = runs.find((item) => key.startsWith(`${item.key}:`));
	if (!run) return undefined;
	const units = [unitOf(run.fromPort), unitOf(run.toPort)].filter((u): u is string => Boolean(u));
	return units.length ? new Set(units) : undefined;
}
