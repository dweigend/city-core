/**
 * Local-frame (A9) transition adapter from a docking Port to an adjacent deck elevation.
 * Smooth S-curve slopes handle rises within maxOutdoorRise and maxGrade; steeper rises return 'needs-core'.
 */

import type { LinkReason, Port, Vec3 } from '../ports.ts';
import { buildChordSections, rightXZ, type SampledRun, unitXZ } from './chord.ts';
import { checkSectionsClear } from './clearance.ts';
import type { ClearanceWorld } from './clearance-world.ts';
import { buildFacadeFlarePatches } from './patch.ts';
import type { SkywayPatch, SkywayRun } from './skyway-plan.ts';

/** Classification of a feasible local-frame Port transition. */
export type AdapterKind = 'flush' | 'gentle-slope' | 'ramp';

/** Metric limits for fitting one Port transition adapter. */
export interface AdapterOptions {
	readonly key: string;
	readonly child: string;
	readonly width: number;
	readonly maxGrade: number;
	readonly maxOutdoorRise: number;
	readonly thickness: number;
	readonly headroom: number;
	/** Outward run distance from the Port threshold in meters. */
	readonly reach: number;
	/** Optional lateral shift along the facade tangent in meters. */
	readonly along?: number;
}

/** Feasible adapter geometry or deterministic rejection reason. */
export type AdapterResult =
	| {
			readonly feasible: true;
			readonly kind: AdapterKind;
			readonly run: SkywayRun;
			readonly patches: readonly SkywayPatch[];
			readonly length: number;
			readonly rise: number;
			readonly grade: number;
	  }
	| { readonly feasible: false; readonly reason: LinkReason };

/** Maps Port-local (along, out, y) coordinates into world meters (A9). */
export function portLocalPoint(port: Port, along: number, out: number, y = port.point[1]): Vec3 {
	const [outX, outZ] = unitXZ(port.normal[0], port.normal[2]);
	const [tanX, tanZ] = rightXZ(outX, outZ);
	return [port.point[0] + tanX * along + outX * out, y, port.point[2] + tanZ * along + outZ * out];
}

/** Fits a continuous smooth transition adapter from a Port to targetY, verified against ClearanceWorld. */
export function fitPortAdapter(
	world: ClearanceWorld,
	port: Port,
	targetY: number,
	options: AdapterOptions
): AdapterResult {
	const rise = targetY - port.point[1];
	if (Math.abs(rise) > options.maxOutdoorRise + 1e-4)
		return { feasible: false, reason: 'needs-core' };
	const dirXZ = unitXZ(port.normal[0], port.normal[2]);
	const halfWidth = Math.max(0.75, Math.min(options.width * 0.5, port.width * 0.5));
	const endPoint = portLocalPoint(port, options.along ?? 0, options.reach, targetY);
	const sampled = buildChordSections(
		{ point: port.point, dirXZ, halfWidth },
		{ point: endPoint, dirXZ, halfWidth },
		{ step: 0.45, minHandle: 0.25 }
	);
	if (sampled.maxGrade > options.maxGrade + 1e-4) return { feasible: false, reason: 'grade' };
	const hit = checkSectionsClear(world, sampled.sections, {
		thickness: options.thickness,
		headroom: options.headroom,
		allowGroundTouch: port.kind === 'door' || port.kind === 'ground',
		startIgnoreUnit: port.unit
	});
	if (hit) return { feasible: false, reason: hit };
	return buildAdapterSuccess(world, port, sampled, halfWidth, rise, options);
}

function buildAdapterSuccess(
	world: ClearanceWorld,
	port: Port,
	sampled: SampledRun,
	halfWidth: number,
	rise: number,
	options: AdapterOptions
): AdapterResult {
	const run: SkywayRun = Object.freeze({
		key: options.key,
		child: options.child,
		kind: 'adapter',
		sections: sampled.sections,
		thickness: options.thickness,
		grade: sampled.maxGrade,
		length: sampled.length,
		rise,
		fromPort: port.key,
		capStart: 'none',
		capEnd: 'round'
	});
	const patches = buildFacadeFlarePatches(world, port, port.point[1], halfWidth, {
		key: options.key,
		child: options.child,
		thickness: options.thickness,
		headroom: options.headroom,
		flareAlong: 0.85,
		flareOut: Math.min(0.65, options.reach * 0.45)
	});
	return {
		feasible: true,
		kind: classifyAdapter(sampled.maxGrade),
		run,
		patches: Object.freeze(patches),
		length: sampled.length,
		rise,
		grade: sampled.maxGrade
	};
}

function classifyAdapter(grade: number): AdapterKind {
	if (grade < 0.002) return 'flush';
	return grade < 0.04 ? 'gentle-slope' : 'ramp';
}
