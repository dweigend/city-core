/** Small sculpted plants that live in pockets, bowls and habitat tiles (A6, A9). */

import {
	BufferGeometry,
	Euler,
	Float32BufferAttribute,
	IcosahedronGeometry,
	Vector3
} from 'three/webgpu';
import type { Vec3 } from '../../../../sim/ports.ts';
import { GOLDEN_ANGLE } from '../leaf-material.ts';
import { type EcoPaint, ecoPaints } from './eco-paints.ts';
import { ecoPart } from './eco-parts.ts';

const LEAFLETS = 6;
const SUCCULENT_LEAVES = 17;

/** Fan of arching fronds with paired leaflets. `reach` in meters. */
export function fernTuft(
	at: Vec3,
	reach: number,
	random: () => number,
	fronds: number
): BufferGeometry {
	const positions = Array.from({ length: fronds }, (_, i) => {
		const yaw = (i / fronds - 0.5) * 2.7 + (random() - 0.5) * 0.4;
		const lift = 0.5 + random() * 0.75;
		return frond(yaw, lift, reach * (0.75 + random() * 0.45));
	});
	return rooted(positions.flat(), at, ecoPaints.fern);
}

/** Overlapping whorls of pointed succulent leaves. `radius` in meters. */
export function succulentRosette(at: Vec3, radius: number, paint: EcoPaint): BufferGeometry {
	const positions = Array.from({ length: SUCCULENT_LEAVES }, (_, i) => {
		const share = i / SUCCULENT_LEAVES;
		const [cos, sin] = [Math.cos(i * GOLDEN_ANGLE), Math.sin(i * GOLDEN_ANGLE)];
		const reach = radius * (1 - 0.7 * share);
		const lift = radius * (0.18 + 0.75 * share);
		const point = (along: number, across: number, y: number) => [
			cos * along - sin * across,
			y,
			sin * along + cos * across
		];
		const root = point(0, 0, radius * 0.1);
		const tip = point(reach, 0, lift);
		const left = point(reach * 0.62, radius * -0.26, lift * 0.85);
		const right = point(reach * 0.62, radius * 0.26, lift * 0.85);
		return [...root, ...tip, ...left, ...root, ...right, ...tip];
	});
	return rooted(positions.flat(), at, paint);
}

/** Moss cushion that bulges toward `+z`, flattened to half its radius. */
export function mossDome(at: Vec3, radius: number, random: () => number): BufferGeometry {
	const dome = new IcosahedronGeometry(radius, 1).scale(1, 0.92 + random() * 0.16, 0.5);
	return ecoPart(dome.translate(...at), ecoPaints.moss, { root: at });
}

/** Triangles of one frond that arches forward from the origin. */
function frond(yaw: number, lift: number, length: number): number[] {
	const turn = new Euler(0, yaw, 0);
	const spine = (t: number) =>
		new Vector3(0, Math.sin(lift) * t - t * t * 0.62, Math.cos(lift) * t + t * t * 0.18)
			.multiplyScalar(length)
			.applyEuler(turn);
	const side = new Vector3(1, 0, 0).applyEuler(turn);
	return Array.from({ length: LEAFLETS }, (_, i) => {
		const low = spine(i / LEAFLETS);
		const high = spine((i + 1.35) / LEAFLETS);
		const spread = length * 0.24 * Math.sin(((i + 0.9) / (LEAFLETS + 0.6)) * Math.PI);
		const tip = low.clone().lerp(high, 0.8);
		const right = tip.clone().addScaledVector(side, spread);
		const left = tip.clone().addScaledVector(side, -spread);
		return [...low, ...right, ...high, ...high, ...left, ...low];
	}).flat();
}

/** Plant from loose triangles that withers to `at`, where it is rooted. */
function rooted(positions: number[], at: Vec3, paint: EcoPaint): BufferGeometry {
	const geometry = new BufferGeometry();
	geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
	geometry.computeVertexNormals();
	return ecoPart(geometry.translate(...at), paint, { root: at });
}
