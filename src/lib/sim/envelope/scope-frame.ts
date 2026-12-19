/**
 * Local orthonormal trapezoid-frame math, profile slice sampling, and orientation helpers for
 * `envelope-scope.ts`. Maps any bottom edge `[a0, b0]` at `y0` and top edge `[a1, b1]` at `y1`
 * into a right-handed `(u, v, w)` scope frame with `topOffset` and `topSpan` (A9, B2, B7).
 */

import type { Vec2, Vec3 } from '../ports.ts';
import type { Orientation } from './envelope-scope.ts';
import { type ProfileStation, sampleProfileSubEdge, widestProfileRing } from './volume-profile.ts';

/** Orthonormal right-handed local frame and trapezoid dimensions for one planar face slice. */
export interface TrapezoidFrame {
	readonly origin: Vec3;
	readonly u: Vec3;
	readonly v: Vec3;
	readonly w: Vec3;
	readonly bottomSpan: number;
	readonly height: number;
	readonly topOffset: number;
	readonly topSpan: number;
}

const MIN_LEN = 1e-6;

/** Builds an orthonormal right-handed `(u, v, w)` frame for one planar trapezoid slice. */
export function buildTrapezoidFrame(
	a0: Vec2,
	b0: Vec2,
	y0: number,
	a1: Vec2,
	b1: Vec2,
	y1: number
): TrapezoidFrame | null {
	const dx0 = b0[0] - a0[0];
	const dz0 = b0[1] - a0[1];
	const bottomSpan = Math.hypot(dx0, dz0);
	const dx1 = b1[0] - a1[0];
	const dz1 = b1[1] - a1[1];
	const rawTopLen = Math.hypot(dx1, dz1);
	const useBottom = bottomSpan >= rawTopLen;
	const refLen = useBottom ? bottomSpan : rawTopLen;
	if (refLen <= MIN_LEN) return null;
	const ux = (useBottom ? dx0 : dx1) / refLen;
	const uz = (useBottom ? dz0 : dz1) / refLen;

	const qx = a1[0] - a0[0];
	const qy = y1 - y0;
	const qz = a1[1] - a0[1];
	const topOffset = qx * ux + qz * uz;
	const vxRaw = qx - topOffset * ux;
	const vzRaw = qz - topOffset * uz;
	const height = Math.hypot(vxRaw, qy, vzRaw);
	if (height <= MIN_LEN) return null;

	const vx = vxRaw / height;
	const vy = qy / height;
	const vz = vzRaw / height;
	// Right-handed outward normal w = u x v (u = [ux, 0, uz]).
	const topSpan = Math.max(0, dx1 * ux + dz1 * uz);
	return {
		origin: Object.freeze([a0[0], y0, a0[1]] as const),
		u: Object.freeze([ux, 0, uz] as const),
		v: Object.freeze([vx, vy, vz] as const),
		w: Object.freeze([-uz * vy, uz * vx - ux * vz, ux * vy] as const),
		bottomSpan,
		height,
		topOffset,
		topSpan
	};
}

/** Samples a planar trapezoid frame from `profile` between elevations `[y0, y1]` along `edge`. */
export function sampleProfileFrame(
	profile: readonly ProfileStation[],
	edge: number,
	y0: number,
	y1: number,
	uFrac: readonly [number, number]
): TrapezoidFrame | null {
	const [a0, b0] = sampleProfileSubEdge(profile, edge, y0, uFrac);
	const [a1, b1] = sampleProfileSubEdge(profile, edge, y1, uFrac);
	return buildTrapezoidFrame(a0, b0, y0, a1, b1, y1);
}

/** Builds a vertical display frame from the widest ring of `profile` across `[y0, y1]`. */
export function widestProfileFrame(
	profile: readonly ProfileStation[],
	edge: number,
	y0: number,
	y1: number,
	uFrac: readonly [number, number]
): TrapezoidFrame | null {
	const widest = widestProfileRing(profile);
	const a = widest[edge];
	const b = widest[(edge + 1) % widest.length];
	const p0: Vec2 = [a[0] + (b[0] - a[0]) * uFrac[0], a[1] + (b[1] - a[1]) * uFrac[0]];
	const p1: Vec2 = [a[0] + (b[0] - a[0]) * uFrac[1], a[1] + (b[1] - a[1]) * uFrac[1]];
	return buildTrapezoidFrame(p0, p1, y0, p0, p1, y1);
}

/** Projects a local `(u, v, w)` coordinate to world XYZ meters. */
export function localToWorld(
	origin: Vec3,
	u: Vec3,
	v: Vec3,
	w: Vec3,
	lu: number,
	lv: number,
	lw = 0
): Vec3 {
	return [
		origin[0] + u[0] * lu + v[0] * lv + w[0] * lw,
		origin[1] + u[1] * lu + v[1] * lv + w[1] * lw,
		origin[2] + u[2] * lu + v[2] * lv + w[2] * lw
	];
}

/** Slices a trapezoid along local `x` using mid-height `refSpan` fractions. */
export function sliceTrapezoidX(
	sizeX: number,
	topOffset: number,
	topSpan: number,
	refSpan: number,
	uFrac: readonly [number, number],
	offset: number,
	extent: number
): {
	uB0: number;
	bottomSpan: number;
	topOffset: number;
	topSpan: number;
	uFrac: readonly [number, number];
} {
	const span = refSpan > MIN_LEN ? refSpan : sizeX;
	const s0 = span > MIN_LEN ? offset / span : 0;
	const s1 = span > MIN_LEN ? (offset + extent) / span : 1;
	const uB0 = s0 * sizeX;
	const uB1 = s1 * sizeX;
	const uT0 = topOffset + s0 * topSpan;
	const uT1 = topOffset + s1 * topSpan;
	const [f0, f1] = uFrac;
	return {
		uB0,
		bottomSpan: Math.max(0, uB1 - uB0),
		topOffset: uT0 - uB0,
		topSpan: Math.max(0, uT1 - uT0),
		uFrac: Object.freeze([f0 + (f1 - f0) * s0, f0 + (f1 - f0) * s1])
	};
}

/** Linearly slices a flat trapezoid along vertical fractions `[t0, t1]` into child bounds. */
export function sliceTrapezoidY(
	sizeX: number,
	sizeY: number,
	topOffset: number,
	topSpan: number,
	t0: number,
	t1: number
): {
	uL0: number;
	slopeOff: number;
	slopeExt: number;
	bottomSpan: number;
	topOffset: number;
	topSpan: number;
} {
	const uL0 = topOffset * t0;
	const uR0 = sizeX + (topOffset + topSpan - sizeX) * t0;
	const uL1 = topOffset * t1;
	const uR1 = sizeX + (topOffset + topSpan - sizeX) * t1;
	return {
		uL0,
		slopeOff: sizeY * t0,
		slopeExt: sizeY * Math.max(0, t1 - t0),
		bottomSpan: Math.max(0, uR0 - uL0),
		topOffset: uL1 - uL0,
		topSpan: Math.max(0, uR1 - uL1)
	};
}

/** Compass bearing in degrees `[0, 360)` from outward horizontal normal (`0 = south`, `90 = east`). */
export function normalAzimuthDeg(wx: number, wz: number): number {
	const raw = ((Math.atan2(wx, wz) * 180) / Math.PI + 360) % 360;
	return raw >= 359.999999 ? 0 : raw;
}

/** Symmetric quadrant binning: exact 45/135/225/315° normals split evenly across quadrants. */
export function azimuthToOrientation(azimuth: number): Orientation {
	const angle = (azimuth + 1e-6) % 360;
	if (angle < 45 || angle >= 315) return 'south';
	if (angle < 135) return 'east';
	if (angle < 225) return 'north';
	return 'west';
}

/** Outward surface slope tilt in degrees `[-90, 90]` (`0 = vertical`, `> 0 = upward slope`). */
export function normalTiltDeg(wy: number): number {
	return Math.asin(Math.max(-1, Math.min(1, wy))) * (180 / Math.PI);
}
