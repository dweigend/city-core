/**
 * Builds smooth 3D cubic-Bezier chords and Catmull-Rom ribbons into plain-data Section[] runs.
 * Triage: T1 – CubicBezierCurve3, CatmullRomCurve3, and MathUtils.smoothstep from three/src/*.
 */

import { CatmullRomCurve3 } from 'three/src/extras/curves/CatmullRomCurve3.js';
import { CubicBezierCurve3 } from 'three/src/extras/curves/CubicBezierCurve3.js';
import { smoothstep } from 'three/src/math/MathUtils.js';
import { Vector3 } from 'three/src/math/Vector3.js';
import type { Section, Vec2, Vec3 } from '../ports.ts';

/** Endpoint specification for one end of a cubic-Bezier elevated chord. */
export interface ChordEnd {
	readonly point: Vec3;
	/** Outward travel direction in XZ at start, or incoming travel direction into end. */
	readonly dirXZ: Vec2;
	readonly halfWidth: number;
	readonly flareWidth?: number;
	readonly flareLength?: number;
}

/** Sampling and handle options for buildChordSections(). */
export interface ChordOptions {
	/** Target arc-length spacing in meters; defaults to 0.75 m. */
	readonly step?: number;
	/** Handle length as fraction of chord distance; defaults to 0.36. */
	readonly handleScale?: number;
	readonly minHandle?: number;
	readonly maxHandle?: number;
	readonly yCurve?: 'smoothstep' | 'linear';
}

/** Sampled chord result with peak grade, 3D length, and tightest horizontal curvature radius. */
export interface SampledRun {
	readonly sections: readonly Section[];
	readonly length: number;
	readonly maxGrade: number;
	readonly minRadius: number;
}

const chordDefaults = {
	step: 0.75,
	handleScale: 0.36,
	minHandle: 1.2,
	maxHandle: 18,
	minStep: 0.45,
	minSamples: 10
} as const;

/** Normalizes a 2D XZ vector with a safe unit fallback. */
export function unitXZ(x: number, z: number): Vec2 {
	const len = Math.hypot(x, z);
	return len > 1e-6 ? [x / len, z / len] : [1, 0];
}

/** Right-hand horizontal perpendicular in XZ for travel direction (tx, tz). */
export function rightXZ(tx: number, tz: number): Vec2 {
	return [-tz, tx];
}

/** Cosine between a horizontal outward normal and the XZ direction toward a target point. */
export function facingCos(origin: Vec3, normal: Vec3, target: Vec3): number {
	const dx = target[0] - origin[0];
	const dz = target[2] - origin[2];
	const span = Math.hypot(dx, dz);
	return span > 1e-6 ? (normal[0] * dx + normal[2] * dz) / span : -1;
}

/**
 * Samples a cubic-Bezier 3D chord with flat S-curve slope transitions at both docks.
 * Uses three.js CubicBezierCurve3 and MathUtils.smoothstep (T1 / B2 allow-list).
 */
export function buildChordSections(
	start: ChordEnd,
	end: ChordEnd,
	options: ChordOptions = {}
): SampledRun {
	const dir0 = unitXZ(start.dirXZ[0], start.dirXZ[1]);
	const dir1 = unitXZ(end.dirXZ[0], end.dirXZ[1]);
	const span = Math.hypot(end.point[0] - start.point[0], end.point[2] - start.point[2]);
	const handle = Math.max(
		options.minHandle ?? chordDefaults.minHandle,
		Math.min(
			options.maxHandle ?? chordDefaults.maxHandle,
			span * (options.handleScale ?? chordDefaults.handleScale)
		)
	);
	const curve = new CubicBezierCurve3(
		new Vector3(start.point[0], 0, start.point[2]),
		new Vector3(start.point[0] + dir0[0] * handle, 0, start.point[2] + dir0[1] * handle),
		new Vector3(end.point[0] - dir1[0] * handle, 0, end.point[2] - dir1[1] * handle),
		new Vector3(end.point[0], 0, end.point[2])
	);
	const step = Math.max(chordDefaults.minStep, options.step ?? chordDefaults.step);
	const divisions = Math.max(chordDefaults.minSamples, Math.ceil((span * 1.25) / step));
	const samples = samplePlanCurve(curve, divisions);
	return assembleChord(samples, start, end, options.yCurve === 'linear');
}

/**
 * Samples a 3D centripetal Catmull-Rom polyline into smooth Section[] with variable half-widths.
 * Uses three.js CatmullRomCurve3 (T1 / B2 allow-list).
 */
export function buildSplineSections(
	points: readonly Vec3[],
	halfWidthAt: (at: number, total: number) => { readonly left: number; readonly right: number },
	step = 1.0
): SampledRun {
	if (points.length < 2) return { sections: [], length: 0, maxGrade: 0, minRadius: Infinity };
	const vectors = points.map(([x, y, z]) => new Vector3(x, y, z));
	const curve = new CatmullRomCurve3(vectors, false, 'centripetal');
	const approx = curve.getLength();
	const divisions = Math.max(4, Math.ceil(approx / Math.max(0.4, step)));
	const raw = curve.getSpacedPoints(divisions);
	return assembleSpline(raw, halfWidthAt);
}

interface PlanSample {
	readonly x: number;
	readonly z: number;
	readonly tx: number;
	readonly tz: number;
	readonly at: number;
}

function samplePlanCurve(curve: CubicBezierCurve3, divisions: number): PlanSample[] {
	const out: PlanSample[] = [];
	const pt = new Vector3();
	const tan = new Vector3();
	let arc = 0;
	for (let i = 0; i <= divisions; i++) {
		const u = i / divisions;
		curve.getPoint(u, pt);
		curve.getTangent(u, tan);
		const [tx, tz] = unitXZ(tan.x, tan.z);
		if (i > 0) arc += Math.hypot(pt.x - out[i - 1].x, pt.z - out[i - 1].z);
		out.push({ x: pt.x, z: pt.z, tx, tz, at: arc });
	}
	return out;
}

function assembleChord(
	samples: readonly PlanSample[],
	start: ChordEnd,
	end: ChordEnd,
	linearY: boolean
): SampledRun {
	const total = Math.max(samples[samples.length - 1]?.at ?? 0, 1e-4);
	const y0 = start.point[1];
	const y1 = end.point[1];
	const flareLen0 = Math.min(start.flareLength ?? 0, total * 0.42);
	const flareLen1 = Math.min(end.flareLength ?? 0, total * 0.42);
	const flareW0 = Math.max(0, (start.flareWidth ?? start.halfWidth) - start.halfWidth);
	const flareW1 = Math.max(0, (end.flareWidth ?? end.halfWidth) - end.halfWidth);
	const sections: Section[] = [];
	for (const cur of samples) {
		const frac = cur.at / total;
		const eased = smoothstep(frac, 0, 1);
		const y = linearY ? y0 + (y1 - y0) * frac : y0 + (y1 - y0) * eased;
		const baseHalf = start.halfWidth + (end.halfWidth - start.halfWidth) * eased;
		const f0 =
			flareLen0 > 1e-3 && cur.at < flareLen0 ? 1 - smoothstep(cur.at / flareLen0, 0, 1) : 0;
		const rem = total - cur.at;
		const f1 = flareLen1 > 1e-3 && rem < flareLen1 ? 1 - smoothstep(rem / flareLen1, 0, 1) : 0;
		const half = baseHalf + flareW0 * f0 * f0 + flareW1 * f1 * f1;
		sections.push(
			Object.freeze({
				point: Object.freeze([cur.x, y, cur.z] as const),
				normal: Object.freeze(rightXZ(cur.tx, cur.tz)),
				at: cur.at,
				left: half,
				right: half
			})
		);
	}
	return measureRun(sections);
}

function assembleSpline(
	points: readonly Vector3[],
	halfWidthAt: (at: number, total: number) => { readonly left: number; readonly right: number }
): SampledRun {
	const stations: number[] = [0];
	for (let i = 1; i < points.length; i++) {
		const dx = points[i].x - points[i - 1].x;
		const dz = points[i].z - points[i - 1].z;
		stations.push(stations[i - 1] + Math.hypot(dx, dz));
	}
	const total = Math.max(stations[stations.length - 1] ?? 0, 1e-4);
	const sections: Section[] = points.map((pt, i) => {
		const prev = points[Math.max(0, i - 1)];
		const next = points[Math.min(points.length - 1, i + 1)];
		const [tx, tz] = unitXZ(next.x - prev.x, next.z - prev.z);
		const width = halfWidthAt(stations[i], total);
		return Object.freeze({
			point: Object.freeze([pt.x, pt.y, pt.z] as const),
			normal: Object.freeze(rightXZ(tx, tz)),
			at: stations[i],
			left: width.left,
			right: width.right
		});
	});
	return measureRun(sections);
}

function measureRun(sections: readonly Section[]): SampledRun {
	let length = 0;
	let maxGrade = 0;
	let minRadius = Infinity;
	for (let i = 1; i < sections.length; i++) {
		const a = sections[i - 1].point;
		const b = sections[i].point;
		const horiz = Math.hypot(b[0] - a[0], b[2] - a[2]);
		const dy = Math.abs(b[1] - a[1]);
		length += Math.hypot(horiz, dy);
		if (horiz > 1e-4) maxGrade = Math.max(maxGrade, dy / horiz);
		if (i > 1) minRadius = Math.min(minRadius, circumradiusXZ(sections[i - 2].point, a, b));
	}
	return { sections: Object.freeze(sections), length, maxGrade, minRadius };
}

function circumradiusXZ(a: Vec3, b: Vec3, c: Vec3): number {
	const ab = Math.hypot(b[0] - a[0], b[2] - a[2]);
	const bc = Math.hypot(c[0] - b[0], c[2] - b[2]);
	const ca = Math.hypot(a[0] - c[0], a[2] - c[2]);
	const area2 = Math.abs((b[0] - a[0]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[0] - a[0]));
	return area2 < 1e-6 ? Infinity : (ab * bc * ca) / (2 * area2);
}
