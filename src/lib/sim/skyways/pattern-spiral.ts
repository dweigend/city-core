/**
 * Implements the 'spiral' Skyways pattern: winds one continuous smooth 3D ramp ribbon around each
 * dry landmass's tallest tower up to reachableSummitY, paired with an internal vertical core and
 * tangential street-flank ground off-ramp.
 */

import type { CityUnit } from '../city/massing.ts';
import type { LinkReport } from '../ports.ts';
import type { SkywayWorldIndex } from './clearance-world.ts';
import { compareKeys } from './key-order.ts';
import type { SkywayReservations } from './reservations.ts';
import type { SkywaysInputs } from './skyway-options.ts';
import type {
	SkywayCoreMarker,
	SkywayLayerPlan,
	SkywayPatch,
	SkywayRun,
	SkywayUpstream
} from './skyway-plan.ts';
import {
	attachSpiralDocks,
	attachSpiralOffRamp,
	type SpiralAttachTarget
} from './spiral-offramps.ts';
import { fitTowerSpiral } from './spiral-route.ts';

/** Evaluates one 'spiral' layer: landmark spirals, tangential street off-ramps, docks, and cores. */
export function buildSpiralLayer(
	world: SkywayWorldIndex,
	upstream: SkywayUpstream,
	child: string,
	revision: number,
	inputs: SkywaysInputs,
	reservations: SkywayReservations
): SkywayLayerPlan {
	const runs: SkywayRun[] = [];
	const patches: SkywayPatch[] = [];
	const cores: SkywayCoreMarker[] = [];
	const reports: LinkReport[] = [];
	const target: SpiralAttachTarget = { world, child, inputs, reservations, runs, patches, reports };
	for (const [land, candidates] of groupLandmarkCandidates(world.unitByKey.values())) {
		fitLandSpiral(target, cores, land, candidates, upstream.floorHeight);
	}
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

function groupLandmarkCandidates(units: Iterable<CityUnit>): Map<number, CityUnit[]> {
	const byLand = new Map<number, CityUnit[]>();
	for (const unit of units) {
		if (unit.landmass < 0 || unit.floors < 4) continue;
		const list = byLand.get(unit.landmass) ?? [];
		list.push(unit);
		byLand.set(unit.landmass, list);
	}
	for (const list of byLand.values()) {
		list.sort((a, b) => b.topY - a.topY || compareKeys(a.key, b.key));
	}
	return new Map([...byLand.entries()].sort((a, b) => a[0] - b[0]));
}

function fitLandSpiral(
	target: SpiralAttachTarget,
	cores: SkywayCoreMarker[],
	land: number,
	candidates: readonly CityUnit[],
	floorHeight: number
): void {
	const key = `${target.child}:spiral-l${land}`;
	for (const tower of candidates.slice(0, 6)) {
		const fitted = fitTowerSpiral(
			target.world.clearance,
			target.reservations,
			tower,
			key,
			floorHeight,
			target.inputs
		);
		if (!fitted) continue;
		if (stageSpiralTower(target, cores, key, land, tower, fitted)) return;
	}
}

function stageSpiralTower(
	target: SpiralAttachTarget,
	cores: SkywayCoreMarker[],
	key: string,
	land: number,
	tower: CityUnit,
	fitted: {
		readonly sections: SkywayRun['sections'];
		readonly length: number;
		readonly grade: number;
		readonly startY: number;
		readonly reachableSummitY: number;
	}
): boolean {
	const run: SkywayRun = Object.freeze({
		key,
		child: target.child,
		kind: 'spiral',
		sections: fitted.sections,
		thickness: target.inputs.thickness,
		grade: fitted.grade,
		length: fitted.length,
		rise: fitted.reachableSummitY - fitted.startY,
		capStart: 'round',
		capEnd: 'round'
	});
	const staging: SpiralAttachTarget = {
		...target,
		reservations: target.reservations.clone(),
		runs: [run],
		patches: [],
		reports: []
	};
	staging.reservations.reserveRun(run);
	const hasOffRamp = attachSpiralOffRamp(staging, run, land);
	if (!hasOffRamp && attachSpiralDocks(staging, run, tower) === 0) return false;
	target.reservations.adopt(staging.reservations);
	target.runs.push(...staging.runs);
	target.patches.push(...staging.patches);
	target.reports.push(...staging.reports);
	emitSummitCore(target, cores, key, tower, fitted, !hasOffRamp);
	return true;
}

function emitSummitCore(
	target: SpiralAttachTarget,
	cores: SkywayCoreMarker[],
	key: string,
	tower: CityUnit,
	fitted: { readonly reachableSummitY: number; readonly length: number; readonly startY: number },
	needsBaseCore: boolean
): void {
	if (needsBaseCore || fitted.reachableSummitY < tower.topY - 0.5) {
		cores.push(
			Object.freeze({
				key: `${key}:core-${tower.key}`,
				child: target.child,
				unit: tower.key,
				center: tower.coreCenter,
				radius: tower.coreRadius,
				bottomY: tower.highGroundY,
				topY: tower.topY
			})
		);
	}
	const r3 = (v: number) => Math.round(v * 1000) / 1000;
	const rise = fitted.reachableSummitY - fitted.startY;
	target.reports.push(
		Object.freeze({ key, feasible: true, length: r3(fitted.length), rise: r3(rise) })
	);
}
