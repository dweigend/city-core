/** Integrates and offsets the two principal line families on a wall or wind tube. */

import { Vector2 } from 'three/src/math/Vector2.js';
import type { FoldBounds } from './brutalist-frame.ts';
import type { TierDesign } from './brutalist-tier.ts';
import { simplifyPolyline } from './core/simplify-ring.ts';

/** Metric section of a cantilever, or one half of a circular wall. */
export interface StressField {
	readonly width: number;
	readonly foot: number;
	readonly head: number;
	readonly pier: number;
	readonly radius?: number;
	readonly solid: number;
	readonly gradient: number;
}

/** Fits the tapered supports and stress domain inside the facade body. */
export function stressField(
	width: number,
	bounds: FoldBounds,
	{ depth, solid, gradient }: TierDesign,
	radius?: number
): StressField {
	const foot = Math.min(bounds.base * 1.24, bounds.head * 0.62);
	const pier = radius ? width * 0.025 : Math.min(width * 0.27, depth * 0.36 + solid * 2.7);
	return { width, foot, head: bounds.head, pier, radius, solid, gradient };
}

/** Returns the clear section between the tapered pier faces. */
export function stressSpan(field: StressField): Vector2[] {
	const { width, foot, head, pier } = field;
	const taper = Math.min(pier * 0.44, 0.65);
	const top = head - Math.min(0.16, (head - foot) * 0.12);
	return [
		new Vector2(pier + taper, foot),
		new Vector2(width - pier - taper, foot),
		new Vector2(width - pier, top),
		new Vector2(pier, top)
	];
}

/** Launches both orthogonal families at the same giant-order stations. */
export function stressRibbons(field: StressField, count: number, detail: number): Vector2[][] {
	const rise = field.head - field.foot;
	const step = Math.max([0.24, 0.42, 0.75][detail], (field.width + rise) / 300);
	const error = [0.018, 0.045, 0.14][detail];
	return Array.from({ length: count }, (_, i) => {
		const seed = new Vector2(field.width / 2, field.foot + ((i + 0.5) * rise) / count);
		return [0, Math.PI / 2].map((family) => ribbon(field, seed, family, step, error));
	}).flat();
}

/** Samples the parabolic thrust opening beneath the stressed field. */
export function arcade(field: StressField, curb: number, flat: boolean, lod: number): Vector2[] {
	const { width, foot, pier } = field;
	const inset = pier + Math.min(width * 0.07, 0.64);
	const span = width - inset * 2;
	const sill = curb + (foot - curb) * 0.12;
	const spring = sill + (foot - sill) * 0.32;
	const rise = flat ? 0 : (foot - spring) * 0.78;
	const steps = flat ? 1 : [18, 12, 6][lod];
	const top = Array.from({ length: steps + 1 }, (_, i) => {
		const x = span * (0.5 - i / steps);
		return new Vector2(width / 2 + x, spring + rise * (1 - 4 * (x / span) ** 2));
	});
	return [new Vector2(inset, sill), new Vector2(width - inset, sill), ...top];
}

/** Angle of the first principal family at a point of the wall, in radians from the horizontal. */
export function stressDirection(
	{ width, head, radius }: Pick<StressField, 'width' | 'head' | 'radius'>,
	x: number,
	y: number
): number {
	const arm = Math.max(0, head - y);
	const half = width / 2;
	const eta = Math.max(-1, Math.min(1, x / half - 1));
	const angle = radius
		? tubeAngle(radius, (x - half) / radius, arm)
		: Math.atan2(2 * (1 - eta ** 2) * half, arm * eta) / 2;
	return Math.PI / 2 - angle;
}

function tubeAngle(radius: number, transverse: number, arm: number): number {
	const phi = Math.PI / 2 + transverse;
	return Math.atan2(4 * radius * Math.sin(phi), arm * Math.cos(phi)) / 2;
}

function ribbon(
	field: StressField,
	seed: Vector2,
	family: number,
	step: number,
	error: number
): Vector2[] {
	const line = simplifyPolyline(trace(field, seed, family, step), error);
	const edges = line.map((point, i) => {
		const tangent = line[Math.min(i + 1, line.length - 1)].clone().sub(line[Math.max(i - 1, 0)]);
		const altitude = Math.max(0, Math.min(1, (point.y - field.foot) / (field.head - field.foot)));
		const growth = field.gradient < 0 ? altitude : 1 - altitude;
		const width = field.solid * (0.62 + 0.47 * Math.abs(field.gradient) * growth);
		const offset = new Vector2(-tangent.y, tangent.x).setLength(width);
		return [point.clone().add(offset), point.clone().sub(offset)];
	});
	return [...edges.map(([left]) => left), ...edges.map(([, right]) => right).reverse()];
}

/**
 * @source https://ocw.camins.upc.edu/repositori/ocw/materials/250952/2025/Continuum_Mechanics_for_Engineers_Second_Edition.pdf#page=368 (isostatics, §7.6.1); https://solidmechanics.org/Text/Chapter5_2/Chapter5_2.htm (Airy stress fields)
 * Adapted from city-reference/geometry-trace-principal-stress-line.ts.
 */
// deviation: takes analytic angles directly and marches into the solid support past the clear section.
function trace(field: StressField, seed: Vector2, family: number, step: number): Vector2[] {
	const angle = stressDirection(field, seed.x, seed.y) + family;
	const backward = follow(field, seed, family, angle + Math.PI, step);
	return [...backward.reverse(), seed, ...follow(field, seed, family, angle, step)];
}

function follow(
	field: StressField,
	seed: Vector2,
	family: number,
	tangent: number,
	step: number
): Vector2[] {
	const points: Vector2[] = [];
	let { x, y } = seed;
	for (let i = 0; i < 460; i++) {
		const angle = align(stressDirection(field, x, y) + family, tangent);
		const midX = x + (step / 2) * Math.cos(angle);
		const midY = y + (step / 2) * Math.sin(angle);
		tangent = align(stressDirection(field, midX, midY) + family, angle);
		x += step * Math.cos(tangent);
		y += step * Math.sin(tangent);
		points.push(new Vector2(x, y));
		if (x < field.pier - 0.8 || x > field.width - field.pier + 0.8) break;
		if (y < field.foot - 0.8 || y > field.head + 0.8) break;
	}
	return points;
}

function align(angle: number, previous: number): number {
	return Math.cos(angle - previous) < 0 ? angle + Math.PI : angle;
}
