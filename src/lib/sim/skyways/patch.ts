/**
 * Builds pure CPU 3D Vec3[][] Patch grids for concave quadratic-Bezier facade dock flares,
 * plus 2D rounded polygon rings for organic SkywayPads.
 * Triage: T1 – QuadraticBezierCurve3 from three/src/extras/curves/QuadraticBezierCurve3.js.
 */

import { QuadraticBezierCurve3 } from 'three/src/extras/curves/QuadraticBezierCurve3.js';
import { Vector3 } from 'three/src/math/Vector3.js';
import type { Port, Vec2, Vec3 } from '../ports.ts';
import { rightXZ, unitXZ } from './chord.ts';
import { type ClearanceCheckOptions, checkPatchClear } from './clearance.ts';
import type { ClearanceWorld } from './clearance-world.ts';
import type { SkywayPatch } from './skyway-plan.ts';

/** Sizing and clearance parameters for facade dock shoulder flares. */
export interface FlarePatchOptions {
	readonly key: string;
	readonly child: string;
	readonly thickness: number;
	readonly headroom: number;
	readonly flareAlong?: number;
	readonly flareOut?: number;
	readonly samples?: number;
}

interface FilletSpec {
	readonly corner: Vec3;
	readonly dirA: Vec3;
	readonly dirB: Vec3;
	readonly lenA: number;
	readonly lenB: number;
	readonly samples: number;
	readonly clear: ClearanceCheckOptions;
}

const defaults = {
	flareAlong: 1.55,
	flareOut: 1.25,
	samples: 6,
	scales: [1, 0.75, 0.5, 0.35] as const
} as const;

/** Emits clearance-verified concave quadratic-Bezier facade flares hugging a docking Port. */
export function buildFacadeFlarePatches(
	world: ClearanceWorld,
	port: Port,
	deckY: number,
	deckHalfWidth: number,
	options: FlarePatchOptions
): SkywayPatch[] {
	const [outX, outZ] = unitXZ(port.normal[0], port.normal[2]);
	const [tanX, tanZ] = rightXZ(outX, outZ);
	const lenA = Math.min(
		options.flareAlong ?? defaults.flareAlong,
		Math.max(0.8, port.width * 0.45)
	);
	const lenB = options.flareOut ?? defaults.flareOut;
	const clear: ClearanceCheckOptions = {
		thickness: options.thickness,
		headroom: options.headroom,
		ignoreUnits: new Set([port.unit])
	};
	const patches: SkywayPatch[] = [];
	for (const sign of [-1, 1] as const) {
		const corner: Vec3 = [
			port.point[0] + outX * 0.04 + tanX * sign * deckHalfWidth,
			deckY,
			port.point[2] + outZ * 0.04 + tanZ * sign * deckHalfWidth
		];
		const grid = fitFilletGrid(world, {
			corner,
			dirA: [tanX * sign, 0, tanZ * sign],
			dirB: [outX, 0, outZ],
			lenA,
			lenB,
			samples: options.samples ?? defaults.samples,
			clear
		});
		if (grid) patches.push(freezeFlare(options, sign, grid));
	}
	return patches;
}

function freezeFlare(
	options: FlarePatchOptions,
	sign: -1 | 1,
	grid: readonly (readonly Vec3[])[]
): SkywayPatch {
	return Object.freeze({
		key: `${options.key}:flare-${sign < 0 ? 'l' : 'r'}`,
		child: options.child,
		grid,
		thickness: options.thickness
	});
}

/** Rounds every corner of a 2D polygon Ring with smooth quadratic-Bezier fillets for SkywayPads. */
export function roundPolygon2D(ring: readonly Vec2[], cornerRadius: number, segments = 4): Vec2[] {
	if (ring.length < 3 || cornerRadius <= 0.05) return ring.map(([x, z]) => [x, z]);
	const out: Vec2[] = [];
	for (let i = 0; i < ring.length; i++) {
		const prev = ring[(i - 1 + ring.length) % ring.length];
		const next = ring[(i + 1) % ring.length];
		appendRoundedCorner(out, prev, ring[i], next, cornerRadius, segments);
	}
	return out;
}

/** Samples one 2 x (samples + 1) concave quadratic-Bezier fillet grid oriented CCW from +Y. */
export function sampleFilletGrid(
	corner: Vec3,
	a: Vec3,
	b: Vec3,
	samples: number
): readonly (readonly Vec3[])[] {
	const cross = (a[0] - corner[0]) * (b[2] - corner[2]) - (a[2] - corner[2]) * (b[0] - corner[0]);
	const curve = new QuadraticBezierCurve3(
		new Vector3(...(cross > 0 ? b : a)),
		new Vector3(...corner),
		new Vector3(...(cross > 0 ? a : b))
	);
	const pivot = Object.freeze([corner[0], corner[1], corner[2]] as const);
	const row0: Vec3[] = [];
	const row1: Vec3[] = [];
	const pt = new Vector3();
	for (let i = 0; i <= samples; i++) {
		curve.getPoint(i / samples, pt);
		row0.push(pivot);
		row1.push(Object.freeze([pt.x, pt.y, pt.z] as const));
	}
	return Object.freeze([Object.freeze(row0), Object.freeze(row1)]);
}

function fitFilletGrid(
	world: ClearanceWorld,
	spec: FilletSpec
): readonly (readonly Vec3[])[] | undefined {
	const { corner, dirA, dirB, lenA, lenB, samples, clear } = spec;
	for (const s of defaults.scales) {
		const a: Vec3 = [
			corner[0] + dirA[0] * lenA * s,
			corner[1] + dirA[1] * lenA * s,
			corner[2] + dirA[2] * lenA * s
		];
		const b: Vec3 = [
			corner[0] + dirB[0] * lenB * s,
			corner[1] + dirB[1] * lenB * s,
			corner[2] + dirB[2] * lenB * s
		];
		const grid = sampleFilletGrid(corner, a, b, samples);
		if (!checkPatchClear(world, grid, clear)) return grid;
	}
	return undefined;
}

function appendRoundedCorner(
	out: Vec2[],
	prev: Vec2,
	cur: Vec2,
	next: Vec2,
	cornerRadius: number,
	segments: number
): void {
	const len1 = Math.hypot(prev[0] - cur[0], prev[1] - cur[1]);
	const len2 = Math.hypot(next[0] - cur[0], next[1] - cur[1]);
	if (len1 < 1e-4 || len2 < 1e-4) {
		out.push([cur[0], cur[1]]);
		return;
	}
	const r = Math.min(cornerRadius, len1 * 0.42, len2 * 0.42);
	const ax = cur[0] + ((prev[0] - cur[0]) / len1) * r;
	const az = cur[1] + ((prev[1] - cur[1]) / len1) * r;
	const bx = cur[0] + ((next[0] - cur[0]) / len2) * r;
	const bz = cur[1] + ((next[1] - cur[1]) / len2) * r;
	for (let i = 0; i <= segments; i++) {
		const t = i / segments;
		const inv = 1 - t;
		out.push([
			inv * inv * ax + 2 * inv * t * cur[0] + t * t * bx,
			inv * inv * az + 2 * inv * t * cur[1] + t * t * bz
		]);
	}
}
