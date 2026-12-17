/** Links outward gallery ribbon sockets across streets with SAT-verified curved bridges. */

import type { LinkReport, Vec3 } from '../ports.ts';
import { buildChordSections, facingCos, unitXZ } from './chord.ts';
import { checkSectionsClear } from './clearance.ts';
import type { SkywayWorldIndex } from './pattern-requests.ts';
import type { SkywayReservations } from './reservations.ts';
import type { SkywaysInputs } from './skyway-options.ts';
import type { SkywayRun } from './skyway-plan.ts';

/** Outward docking socket exposed along the exterior edge of a built gallery ribbon. */
export interface GallerySocket {
	readonly key: string;
	readonly runKey: string;
	readonly unit: string;
	readonly landmass: number;
	readonly point: Vec3;
	readonly normal: Vec3;
}

const limits = { bridgeStep: 0.65, minFacing: 0.45, maxBridgeSpan: 34 } as const;

/** Connects facing dry gallery sockets across different units using smooth cubic-Bezier chords. */
export function connectGalleryBridges(
	world: SkywayWorldIndex,
	child: string,
	inputs: SkywaysInputs,
	sockets: readonly GallerySocket[],
	reservations: SkywayReservations,
	runs: SkywayRun[],
	reports: LinkReport[]
): void {
	const used = new Set<string>();
	let built = 0;
	for (let i = 0; i < sockets.length && built < inputs.maxLinks; i++) {
		const a = sockets[i];
		if (used.has(a.key)) continue;
		const partner = findPartner(a, sockets, i + 1, inputs, used);
		if (partner && buildBridge(world, child, inputs, a, partner, reservations, runs, reports, used))
			built++;
	}
}

function findPartner(
	a: GallerySocket,
	sockets: readonly GallerySocket[],
	start: number,
	inputs: SkywaysInputs,
	used: ReadonlySet<string>
): GallerySocket | undefined {
	let best: { sock: GallerySocket; span: number } | undefined;
	const maxSpan = Math.min(inputs.maxSpan, limits.maxBridgeSpan);
	for (let j = start; j < sockets.length; j++) {
		const b = sockets[j];
		if (used.has(b.key) || b.unit === a.unit || b.landmass !== a.landmass) continue;
		if (Math.abs(b.point[1] - a.point[1]) > inputs.maxOutdoorRise) continue;
		const span = Math.hypot(b.point[0] - a.point[0], b.point[2] - a.point[2]);
		if (span < inputs.minSpan || span > maxSpan) continue;
		const align = Math.min(
			facingCos(a.point, a.normal, b.point),
			facingCos(b.point, b.normal, a.point)
		);
		if (align >= limits.minFacing && (!best || span < best.span)) best = { sock: b, span };
	}
	return best?.sock;
}

function buildBridge(
	world: SkywayWorldIndex,
	child: string,
	inputs: SkywaysInputs,
	a: GallerySocket,
	b: GallerySocket,
	reservations: SkywayReservations,
	runs: SkywayRun[],
	reports: LinkReport[],
	used: Set<string>
): boolean {
	const half = inputs.width * 0.5;
	const sampled = buildChordSections(
		{ point: a.point, dirXZ: unitXZ(a.normal[0], a.normal[2]), halfWidth: half },
		{ point: b.point, dirXZ: unitXZ(-b.normal[0], -b.normal[2]), halfWidth: half },
		{ step: limits.bridgeStep }
	);
	if (sampled.maxGrade > inputs.maxGrade + 1e-4 || sampled.minRadius <= half * 1.05) return false;
	const key = `${child}-galbr-${runs.length}`;
	const { thickness, headroom, clashGap } = inputs;
	if (checkSectionsClear(world.clearance, sampled.sections, { thickness, headroom })) return false;
	const hosts = new Set([key, a.runKey, b.runKey]);
	if (reservations.checkClash(sampled.sections, clashGap, hosts)) return false;
	const rise = b.point[1] - a.point[1];
	const run: SkywayRun = Object.freeze({
		key,
		child,
		kind: 'chord',
		sections: sampled.sections,
		thickness,
		grade: sampled.maxGrade,
		length: sampled.length,
		rise,
		fromPort: a.key,
		toPort: b.key
	});
	reservations.reserveRun(run);
	runs.push(run);
	used.add(a.key);
	used.add(b.key);
	reports.push(
		Object.freeze({
			key,
			feasible: true,
			length: Math.round(sampled.length * 1000) / 1000,
			rise: Math.round(rise * 1000) / 1000
		})
	);
	return true;
}
