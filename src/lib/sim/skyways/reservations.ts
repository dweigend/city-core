/**
 * Shared port and 3D deck-envelope reservations for deterministic sibling-order priority.
 * Earlier sibling Skyways layers reserve sockets and 3D strips; later layers route around them.
 */

import type { LinkReason, Section, Vec3 } from '../ports.ts';
import type { SkywayPad, SkywayPatch, SkywayRun } from './skyway-plan.ts';

/** Reserved deck segment prism for deterministic inter-skyway clash detection. */
export interface ReservedPiece {
	readonly a: Vec3;
	readonly b: Vec3;
	readonly half: number;
	readonly owner: string;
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

	/** Appends a bounding piece for a horizontal SkywayPad so later layers cannot clash with it. */
	reservePad(pad: SkywayPad): void {
		if (!pad.outer.length) return;
		let [minX, maxX, minZ, maxZ] = [Infinity, -Infinity, Infinity, -Infinity];
		for (const [x, z] of pad.outer) {
			if (x < minX) minX = x;
			if (x > maxX) maxX = x;
			if (z < minZ) minZ = z;
			if (z > maxZ) maxZ = z;
		}
		const [cx, cz] = [(minX + maxX) * 0.5, (minZ + maxZ) * 0.5];
		const half = Math.max(maxX - minX, maxZ - minZ) * 0.5;
		this.pieces.push({ a: [cx, pad.y, cz], b: [cx, pad.y, cz], half, owner: pad.key });
	}

	/** Checks whether any section segment clashes with reserved pieces within clashGap meters. */
	checkClash(
		sections: readonly Section[],
		clashGap: number,
		ignoreOwner?: string | ReadonlySet<string>,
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

function hitsPieces(
	a: Vec3,
	b: Vec3,
	half: number,
	pieces: readonly ReservedPiece[],
	clashGap: number,
	ignoreOwner?: string | ReadonlySet<string>
): boolean {
	for (const piece of pieces) {
		if (
			typeof ignoreOwner === 'string' ? piece.owner === ignoreOwner : ignoreOwner?.has(piece.owner)
		)
			continue;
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

const midpoint3 = (a: Vec3, b: Vec3): Vec3 => [
	(a[0] + b[0]) * 0.5,
	(a[1] + b[1]) * 0.5,
	(a[2] + b[2]) * 0.5
];
const distXZ = (a: Vec3, b: Vec3): number => Math.hypot(b[0] - a[0], b[2] - a[2]);
const clamp01 = (value: number): number => Math.max(0, Math.min(1, value));
