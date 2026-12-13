/** Builds the preview lighting, ground, and instanced placeholder meshes. */

import * as THREE from 'three/webgpu';
import type { CityScene } from '../sim/city-scene.ts';
import { rng } from '../sim/seeded-random.ts';

export type Disposable = THREE.BufferGeometry | THREE.Material | THREE.DirectionalLight;
type Boxes = THREE.InstancedMesh<THREE.BoxGeometry, THREE.MeshStandardNodeMaterial>;

interface StageGroup {
	/** Objects attached to the renderer's scene. */
	readonly group: THREE.Group;
	/** Resources the renderer must dispose with the stage. */
	readonly disposables: readonly Disposable[];
}

export const defaults = {
	background: 0x1a1e26,
	light: {
		sky: 0xdce6f5,
		ambientGround: 0x2a2f3a,
		ambientIntensity: 0.9,
		sunColor: 0xfff4e4,
		sunIntensity: 2.2,
		sunPosition: [30, 45, 25],
		rimColor: 0x7fa6d6,
		rimIntensity: 0.5,
		rimPosition: [-25, 20, -30],
		shadowResolution: 2048,
		shadowExtent: 40,
		shadowNear: 1,
		shadowFar: 140,
		shadowBias: -0.0005
	},
	ground: {
		size: 160,
		color: 0x252b36,
		roughness: 0.92,
		metalness: 0.05,
		lineSpacing: 2,
		lineHeight: 0.01,
		centerLineColor: 0x394254,
		lineColor: 0x2e3544
	},
	layout: {
		capacity: 64,
		initialCount: 5,
		perStep: 2,
		growthSteps: 12,
		growthPerStep: 0.05,
		spacing: 1.55,
		rotationSpread: 0.5,
		center: { footprint: 1.6, footprintSpread: 0.7, height: 2.4, heightSpread: 2.2 },
		outer: { footprint: 0.75, footprintSpread: 0.85, height: 0.7, heightSpread: 2.6 }
	},
	blocks: {
		roughness: 0.65,
		metalness: 0.1,
		lightnessSpread: 0.08
	}
} as const;

const GOLDEN_ANGLE = 2.399963229728653;
const transform = new THREE.Object3D();
const PALETTE = [0xd8c3a5, 0x8e9aaf, 0xc87d65, 0x7393a7, 0xb5b8a3];
const instanceColor = new THREE.Color();

/** Selects the backend and stage lighting settings once at construction. */
export function configureRenderer(
	canvas: HTMLCanvasElement | undefined,
	antialias: boolean,
	pixelRatio: number,
	exposure: number
): THREE.WebGPURenderer {
	const renderer = new THREE.WebGPURenderer({ canvas, antialias });
	renderer.setPixelRatio(pixelRatio);
	renderer.shadowMap.enabled = true;
	renderer.shadowMap.type = THREE.PCFShadowMap;
	renderer.toneMapping = THREE.ACESFilmicToneMapping;
	renderer.toneMappingExposure = exposure;
	return renderer;
}

/** Builds static lighting. Disposing the directional lights frees their shadow maps. */
export function buildLights(): StageGroup {
	const light = defaults.light;
	const hemisphere = new THREE.HemisphereLight(
		light.sky,
		light.ambientGround,
		light.ambientIntensity
	);
	const sun = new THREE.DirectionalLight(light.sunColor, light.sunIntensity);
	sun.position.set(...light.sunPosition);
	sun.castShadow = true;
	sun.shadow.mapSize.set(light.shadowResolution, light.shadowResolution);
	sun.shadow.bias = light.shadowBias;
	const shadowCamera = sun.shadow.camera;
	shadowCamera.near = light.shadowNear;
	shadowCamera.far = light.shadowFar;
	shadowCamera.left = -light.shadowExtent;
	shadowCamera.right = light.shadowExtent;
	shadowCamera.top = light.shadowExtent;
	shadowCamera.bottom = -light.shadowExtent;

	const rim = new THREE.DirectionalLight(light.rimColor, light.rimIntensity);
	rim.position.set(...light.rimPosition);
	return { group: new THREE.Group().add(hemisphere, sun, rim), disposables: [sun, rim] };
}

/** Builds the fixed ground plane and grid once per renderer. */
export function buildGround(): StageGroup {
	const ground = defaults.ground;
	const geometry = new THREE.PlaneGeometry(ground.size, ground.size);
	const material = new THREE.MeshStandardNodeMaterial({
		color: ground.color,
		roughness: ground.roughness,
		metalness: ground.metalness
	});
	const plane = new THREE.Mesh(geometry, material);
	plane.rotation.x = -Math.PI / 2;
	plane.receiveShadow = true;

	const guide = new THREE.GridHelper(
		ground.size,
		ground.size / ground.lineSpacing,
		ground.centerLineColor,
		ground.lineColor
	);
	guide.position.y = ground.lineHeight;
	return {
		group: new THREE.Group().add(plane, guide),
		disposables: [geometry, material, guide.geometry, guide.material]
	};
}

/** Allocates capacity for a single draw. The renderer owns mesh, geometry and material. */
export function buildBoxes(count: number): Boxes {
	const geometry = new THREE.BoxGeometry(1, 1, 1);
	const material = new THREE.MeshStandardNodeMaterial({
		roughness: defaults.blocks.roughness,
		metalness: defaults.blocks.metalness
	});
	const mesh = new THREE.InstancedMesh(geometry, material, count);
	mesh.castShadow = true;
	mesh.receiveShadow = true;
	mesh.count = 0;
	return mesh;
}

/** Rewrites matrices, colors and bounds once per dirty scene (A8 structure change). */
export function syncBlocks(mesh: Boxes, scene: CityScene): void {
	const { capacity, initialCount, perStep, growthSteps, growthPerStep, spacing } = defaults.layout;
	// Placeholder blocks illustrate the clock until the scene has its own children.
	const count =
		scene.children.length > 0 ? 0 : Math.min(capacity, initialCount + scene.step * perStep);
	const nextRandom = rng(scene.seed);
	const angleOffset = nextRandom() * Math.PI * 2;
	const growth = 1 + Math.min(scene.step, growthSteps) * growthPerStep;

	for (let i = 0; i < count; i++) {
		const radius = spacing * Math.sqrt(i);
		const angle = angleOffset + i * GOLDEN_ANGLE;
		const size = blockSize(i === 0, nextRandom);
		const height = size.height * growth;
		transform.position.set(Math.cos(angle) * radius, height / 2, Math.sin(angle) * radius);
		transform.rotation.set(0, (nextRandom() - 0.5) * defaults.layout.rotationSpread, 0);
		transform.scale.set(size.width, height, size.depth);
		writeInstance(mesh, i, nextRandom);
	}
	finishInstances(mesh, count);
}

function blockSize(isCenter: boolean, nextRandom: () => number) {
	const size = isCenter ? defaults.layout.center : defaults.layout.outer;
	return {
		width: size.footprint + nextRandom() * size.footprintSpread,
		depth: size.footprint + nextRandom() * size.footprintSpread,
		height: size.height + nextRandom() * size.heightSpread
	};
}

function writeInstance(mesh: THREE.InstancedMesh, index: number, nextRandom: () => number): void {
	transform.updateMatrix();
	mesh.setMatrixAt(index, transform.matrix);
	const color = PALETTE[Math.floor(nextRandom() * PALETTE.length)];
	const lightness = (nextRandom() - 0.5) * defaults.blocks.lightnessSpread;
	mesh.setColorAt(index, instanceColor.setHex(color).offsetHSL(0, 0, lightness));
}

function finishInstances(mesh: THREE.InstancedMesh, count: number): void {
	mesh.count = count;
	mesh.visible = count > 0;
	mesh.computeBoundingSphere();
	mesh.instanceMatrix.needsUpdate = true;
	if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
}
