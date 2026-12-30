/** Falling ribbons and the water columns in the sight gauges of the cisterns (A8, B5). */

import {
	cos,
	fract,
	instanceIndex,
	mix,
	normalGeometry,
	positionGeometry,
	sin,
	smoothstep,
	time,
	uv,
	varying,
	vec3
} from 'three/tsl';
import {
	CylinderGeometry,
	DoubleSide,
	Float32BufferAttribute,
	InstancedBufferGeometry,
	type MeshToonNodeMaterial,
	type Node
} from 'three/webgpu';
import {
	applyGouache,
	createGouacheMaterial,
	ink,
	viewNormal
} from '../../craft/gouache-shading.ts';
import type { FloraUniforms } from '../../flora-uniforms.ts';
import type { InstanceRows } from '../instance-rows.ts';

const RIBBON = { width: 0.034, height: 0.34 } as const;
const COLUMN_RADIUS = 0.026;
/** Rise and fall of the water level in meters while the pump runs. */
const RIPPLE = 0.012;
const DEEP = ink(0x3f86a3);
const FOAM = ink(0xcfe9ee);
const STORED = ink(0x2f7fa6);

/** Upright quad of one unit around the origin. */
export function createRibbonGeometry(): InstancedBufferGeometry {
	const geometry = new InstancedBufferGeometry();
	const corners = [-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0];
	geometry.setAttribute('position', new Float32BufferAttribute(corners, 3));
	geometry.setAttribute('uv', new Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
	geometry.setIndex([0, 1, 2, 0, 2, 3]);
	return geometry;
}

/** Column of unit height that stands on y = 0, with its radius in meters. */
export function createColumnGeometry(): InstancedBufferGeometry {
	const cylinder = new CylinderGeometry(COLUMN_RADIUS, COLUMN_RADIUS, 1, 10).translate(0, 0.5, 0);
	const geometry = new InstancedBufferGeometry();
	geometry.setAttribute('position', cylinder.getAttribute('position'));
	geometry.setAttribute('normal', cylinder.getAttribute('normal'));
	geometry.setIndex(cylinder.getIndex());
	return geometry;
}

/** Ribbons that lie flat on their wall. `streaks` comes from `waterStreaks`. */
export function createStreakMaterial(
	streaks: InstanceRows,
	{ craft, flow }: FloraUniforms
): MeshToonNodeMaterial {
	const start = streaks.read(instanceIndex).toVar();
	const { x: heading, y: strength, z: phase, w: pace } = streaks.read(instanceIndex, 1).toVar();
	const normal = vec3(cos(heading), 0, sin(heading)).toVar();
	const across = vec3(normal.z, 0, normal.x.negate());
	const speed = flow.mul(pace).mul(strength.mul(0.4).add(0.35));
	const fall = fract(time.mul(speed).add(phase)).toVar();
	const length = start.w.mul(0.45).min(RIBBON.height);
	const material = createGouacheMaterial(craft, {
		side: DoubleSide,
		transparent: true,
		forceSinglePass: true,
		depthWrite: false
	});
	material.positionNode = start.xyz
		.add(across.mul(positionGeometry.x.mul(RIBBON.width)))
		.add(vec3(0, positionGeometry.y.mul(length).sub(fall.mul(start.w)), 0));
	material.normalNode = viewNormal(normal);
	const down = uv().y.oneMinus();
	const pigment = mix(DEEP, FOAM, down);
	applyGouache(material, craft, { pigment, crown: down.mul(0.4).add(0.4) }, { hatch: 0 });
	const life = smoothstep(0, 0.12, fall).mul(fadeOut(0.82, 1, fall));
	const visibility = varying(life.mul(strength.mul(0.6).add(0.2)).mul(flow.min(1)));
	material.opacityNode = smoothstep(0, 0.45, down)
		.mul(fadeOut(0.55, 1, uv().y))
		.mul(visibility);
	return material;
}

/** Water columns. Each row holds the foot of a column and its height in meters. */
export function createColumnMaterial(
	columns: InstanceRows,
	{ craft, flow }: FloraUniforms
): MeshToonNodeMaterial {
	const foot = columns.read(instanceIndex).toVar();
	const ripple = sin(time.mul(1.7).add(foot.x.add(foot.z)))
		.mul(flow)
		.mul(RIPPLE);
	const level = foot.w.add(ripple.mul(smoothstep(0, 0.1, foot.w)));
	const material = createGouacheMaterial(craft);
	material.positionNode = foot.xyz.add(positionGeometry.mul(vec3(1, level, 1)));
	material.normalNode = viewNormal(normalGeometry);
	const crown = varying(positionGeometry.y).mul(0.5).add(0.35);
	applyGouache(material, craft, { pigment: STORED, crown }, { isRound: true, hatch: 0 });
	return material;
}

function fadeOut(low: number, high: number, value: Node<'float'>): Node<'float'> {
	return smoothstep(low, high, value).oneMinus();
}
