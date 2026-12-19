/**
 * Smooth deterministic 3x3 Gaussian hardware-PCF shadow filter (36 effective bilinear taps, zero
 * per-pixel stochastic grain) and structural shadow-frustum fitting for `CityRenderer` (T2, A8).
 */

import { add, Fn, float, int, texture, vec2 } from 'three/tsl';
import {
	Box3,
	type DepthTexture,
	type DirectionalLight,
	type DirectionalLightShadow,
	type Node,
	type Object3D,
	Vector3
} from 'three/webgpu';

type FilterableShadow = DirectionalLightShadow & { filterNode?: unknown };

const MIN_EXTENT = 16;
const MAX_EXTENT = 130;
const SHADOW_RADIUS = 1.6;
const SUN_DISTANCE_FACTOR = 1.6;
const NORMAL_BIAS_TEXELS = 1.4;
const DEFAULT_EXTENT = 40;
const SUN_DIR = new Vector3(30, 45, 25).normalize();

const KERNEL: readonly (readonly [dx: number, dy: number, weight: number])[] = [
	[-1, -1, 1 / 16],
	[0, -1, 2 / 16],
	[1, -1, 1 / 16],
	[-1, 0, 2 / 16],
	[0, 0, 4 / 16],
	[1, 0, 2 / 16],
	[-1, 1, 1 / 16],
	[0, 1, 2 / 16],
	[1, 1, 1 / 16]
];

const scratchBox = new Box3();
const scratchCenter = new Vector3();
const scratchSize = new Vector3();

/** Deterministic 3x3 Gaussian hardware-PCF filter replacing Three's noisy 5-tap IGN default. */
export const smoothPcfShadowFilter = Fn((inputs: Readonly<Record<string, unknown>>) => {
	const depthTexture = inputs.depthTexture as DepthTexture;
	const shadowCoord = inputs.shadowCoord as Node<'vec3'>;
	const shadow = inputs.shadow as DirectionalLightShadow;
	const depthLayer = inputs.depthLayer as number | undefined;
	const texel = vec2(shadow.radius / shadow.mapSize.x, shadow.radius / shadow.mapSize.y);
	let sum: Node<'float'> = float(0);
	for (const [dx, dy, weight] of KERNEL) {
		const uv = shadowCoord.xy.add(vec2(dx, dy).mul(texel));
		let sample = texture(depthTexture, uv);
		if (depthTexture.isArrayTexture && depthLayer !== undefined) {
			sample = sample.depth(int(depthLayer));
		}
		const tap = sample.compare(shadowCoord.z) as unknown as Node<'float'>;
		sum = add(sum, tap.mul(weight));
	}
	return sum;
});

/** Attaches the smooth deterministic 3x3 hardware-PCF filter and calibrated radius to `sun`. */
export function attachSmoothShadow(sun: DirectionalLight): void {
	sun.shadow.radius = SHADOW_RADIUS;
	(sun.shadow as FilterableShadow).filterNode = smoothPcfShadowFilter;
}

/**
 * Fits `sun`'s orthographic shadow frustum tightly around visible shadow casters on structural
 * scene changes (A8), scaling `normalBias` proportionally to shadow-map texel width.
 */
export function fitSunShadow(sun: DirectionalLight, root: Object3D, excluded: Object3D): void {
	scratchBox.makeEmpty();
	root.updateMatrixWorld(true);
	root.traverse((obj) => {
		if (!obj.visible || !obj.castShadow || isDescendantOf(obj, excluded)) return;
		scratchBox.expandByObject(obj);
	});
	const extent = resolveExtent();
	const center = scratchBox.isEmpty()
		? scratchCenter.set(0, 0, 0)
		: scratchBox.getCenter(scratchCenter);
	const dist = Math.max(55, extent * SUN_DISTANCE_FACTOR);
	sun.target.position.copy(center);
	sun.target.updateMatrixWorld();
	sun.position.copy(center).addScaledVector(SUN_DIR, dist);
	const cam = sun.shadow.camera;
	cam.left = -extent;
	cam.right = extent;
	cam.top = extent;
	cam.bottom = -extent;
	cam.near = Math.max(1, dist - extent * 2.2);
	cam.far = dist + extent * 2.4;
	cam.updateProjectionMatrix();
	const texelMeters = (extent * 2) / sun.shadow.mapSize.x;
	sun.shadow.normalBias = texelMeters * NORMAL_BIAS_TEXELS;
}

function resolveExtent(): number {
	if (scratchBox.isEmpty()) return DEFAULT_EXTENT;
	scratchBox.getSize(scratchSize);
	const radius = Math.hypot(scratchSize.x, scratchSize.y, scratchSize.z) * 0.65;
	return Math.max(MIN_EXTENT, Math.min(MAX_EXTENT, Math.ceil(radius + 4)));
}

function isDescendantOf(node: Object3D, ancestor: Object3D): boolean {
	let current: Object3D | null = node;
	while (current) {
		if (current === ancestor) return true;
		current = current.parent;
	}
	return false;
}
