/**
 * Shared port and 3D deck-envelope reservations for sibling-order priority, plus full-plan auditing.
 * Earlier sibling Skyways layers reserve sockets and 3D strips; later layers route around them.
 */

import type { LinkReason, Section, Vec3 } from '../ports.ts';
import {
	type ClearanceWorld,
	checkPatchClear,
	checkPolygonClear,
	checkSectionsClear
} from './clearance.ts';
import type { SkywayLayerPlan, SkywayPatch, SkywayPlan, SkywayRun } from './skyway-plan.ts';

/** Reserved deck segment prism for deterministic inter-skyway clash detection. */
export interface ReservedPiece {
	readonly a: Vec3;
	readonly b: Vec3;
	readonly half: number;
	readonly owner: string;
}

/** Full-plan audit summary returned by auditSkywayPlan(). */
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

const clashMargin = 0.35;

/** Tracks occupied docking ports and 3D deck envelopes in deterministic sibling order. */
export class SkywayReservations {
	readonly occupiedPorts: Set<string>;
	readonly pieces: ReservedPiece[];

	/** Creates an empty reservation table or clones an existing snapshot. */
	constructor(ports?: Iterable<string>, pieces?: readonly ReservedPiece[]) {
		this.occupiedPorts = new Set(ports);
		this.pieces = pieces ? pieces.slice() : [];
	}

	/** Copies the current reservation state so earlier sibling layers stay isolated (A8). */
	clone(): SkywayReservations {
		return new SkywayReservations(this.occupiedPorts, this.pieces);
	}

	/** Copies another reservation table's contents into this instance in place. */
	copyFrom(source: SkywayReservations): void {
		this.occupiedPorts.clear();
		for (const port of source.occupiedPorts) this.occupiedPorts.add(port);
		this.pieces.length = 0;
		this.pieces.push(...source.pieces);
	}

	/** Reserves a docking port key and appends all pieces of a built Run. */
	reserveRun(run: SkywayRun, extraHalf = 0): void {
		if (run.fromPort) this.occupiedPorts.add(run.fromPort);
		if (run.toPort) this.occupiedPorts.add(run.toPort);
		for (let i = 1; i < run.sections.length; i++) {
			const prev = run.sections[i - 1];
			const next = run.sections[i];
			const half = Math.max(prev.left, prev.right, next.left, next.right) + extraHalf;
			this.pieces.push({ a: prev.point, b: next.point, half, owner: run.key });
		}
	}

	/** Appends bounding strip pieces for a built Patch so later layers cannot collide with it. */
	reservePatch(patch: SkywayPatch): void {
		for (let row = 1; row < patch.grid.length; row++) {
			this.reservePatchRow(patch.key, patch.grid[row - 1], patch.grid[row]);
		}
	}

	/** Checks whether any section segment clashes with reserved pieces within clashGap meters. */
	checkClash(
		sections: readonly Section[],
		clashGap: number,
		ignoreOwner?: string,
		extraHalf = 0
	): LinkReason | null {
		for (let i = 1; i < sections.length; i++) {
			const p0 = sections[i - 1];
			const p1 = sections[i];
			const half = Math.max(p0.left, p0.right, p1.left, p1.right) + extraHalf;
			if (hitsPieces(p0.point, p1.point, half, this.pieces, clashGap, ignoreOwner)) return 'clash';
		}
		return null;
	}

	/** Deterministic digest for skipping downstream sibling rebuilds when nothing changed. */
	digest(): string {
		return `${this.occupiedPorts.size}:${this.pieces.length}:${[...this.occupiedPorts].join(',')}`;
	}

	private reservePatchRow(owner: string, prev: readonly Vec3[], next: readonly Vec3[]): void {
		const cols = Math.min(prev.length, next.length);
		for (let col = 1; col < cols; col++) {
			const midA = midpoint3(prev[col - 1], next[col - 1]);
			const midB = midpoint3(prev[col], next[col]);
			const span = Math.max(distXZ(prev[col - 1], next[col - 1]), distXZ(prev[col], next[col]));
			this.pieces.push({ a: midA, b: midB, half: Math.max(0.25, span * 0.5), owner });
		}
	}
}

/** Audits every emitted Run, Pad, and Patch in a SkywayPlan using the exact same clearance rules. */
export function auditSkywayPlan(
	world: ClearanceWorld,
	plan: SkywayPlan,
	headroom: number,
	clashGap: number
): SkywayAudit {
	const counts: MutableAudit = {
		waterHits: 0,
		buildingHits: 0,
		terrainHits: 0,
		streetHits: 0,
		clashes: 0
	};
	const seen = new SkywayReservations();
	for (const layer of plan.layers) auditLayer(world, layer, headroom, clashGap, seen, counts);
	return Object.freeze(counts);
}

function auditLayer(
	world: ClearanceWorld,
	layer: SkywayLayerPlan,
	headroom: number,
	clashGap: number,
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
		if (seen.checkClash(run.sections, clashGap, run.key)) counts.clashes++;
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

function hitsPieces(
	a: Vec3,
	b: Vec3,
	half: number,
	pieces: readonly ReservedPiece[],
	clashGap: number,
	ignoreOwner?: string
): boolean {
	for (const piece of pieces) {
		if (ignoreOwner && piece.owner === ignoreOwner) continue;
		const closest = closestSegmentsXZ(a, b, piece.a, piece.b);
		if (closest.distance > half + piece.half + clashMargin) continue;
		const ya = a[1] + (b[1] - a[1]) * closest.s;
		const yb = piece.a[1] + (piece.b[1] - piece.a[1]) * closest.t;
		if (Math.abs(ya - yb) < clashGap) return true;
	}
	return false;
}

function closestSegmentsXZ(p0: Vec3, p1: Vec3, q0: Vec3, q1: Vec3) {
	const ux = p1[0] - p0[0];
	const uz = p1[2] - p0[2];
	const vx = q1[0] - q0[0];
	const vz = q1[2] - q0[2];
	const wx = p0[0] - q0[0];
	const wz = p0[2] - q0[2];
	const a = ux * ux + uz * uz;
	const b = ux * vx + uz * vz;
	const c = vx * vx + vz * vz;
	const d = ux * wx + uz * wz;
	const e = vx * wx + vz * wz;
	const denom = a * c - b * b;
	let s = denom > 1e-9 ? clamp01((b * e - c * d) / denom) : 0;
	let t = c > 1e-9 ? clamp01((b * s + e) / c) : 0;
	s = a > 1e-9 ? clamp01((b * t - d) / a) : 0;
	t = c > 1e-9 ? clamp01((b * s + e) / c) : 0;
	return { s, t, distance: Math.hypot(wx + ux * s - vx * t, wz + uz * s - vz * t) };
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

const midpoint3 = (a: Vec3, b: Vec3): Vec3 => [
	(a[0] + b[0]) * 0.5,
	(a[1] + b[1]) * 0.5,
	(a[2] + b[2]) * 0.5
];
const distXZ = (a: Vec3, b: Vec3): number => Math.hypot(b[0] - a[0], b[2] - a[2]);
const clamp01 = (value: number): number => Math.max(0, Math.min(1, value));
