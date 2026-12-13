/** Draws the instanced placeholder blocks that illustrate the clock of an empty scene. */

import * as THREE from 'three/webgpu';
import type { CityScene } from '../sim/city-scene.ts';
import { rng } from '../sim/seeded-random.ts';

export type Boxes = THREE.InstancedMesh<THREE.BoxGeometry, THREE.MeshStandardNodeMaterial>;

/** Spiral layout in meters and radians, plus the shared block material. */
export const defaults = {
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

/** Sunflower spiral increment in radians. */
const GOLDEN_ANGLE = 2.399963229728653;
/** Centers a unit random value on zero. */
const MIDPOINT = 0.5;
const transform = new THREE.Object3D();
const PALETTE = [0xd8c3a5, 0x8e9aaf, 0xc87d65, 0x7393a7, 0xb5b8a3];
const instanceColor = new THREE.Color();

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
	if (!count) {
		mesh.count = 0;
		mesh.visible = false;
		return;
	}
	const nextRandom = rng(scene.seed);
	const angleOffset = nextRandom() * Math.PI * 2;
	const growth = 1 + Math.min(scene.step, growthSteps) * growthPerStep;

	for (let i = 0; i < count; i++) {
		const radius = spacing * Math.sqrt(i);
		const angle = angleOffset + i * GOLDEN_ANGLE;
		const size = blockSize(i === 0, nextRandom);
		const height = size.height * growth;
		transform.position.set(Math.cos(angle) * radius, height / 2, Math.sin(angle) * radius);
		transform.rotation.set(0, (nextRandom() - MIDPOINT) * defaults.layout.rotationSpread, 0);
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
	const lightness = (nextRandom() - MIDPOINT) * defaults.blocks.lightnessSpread;
	mesh.setColorAt(index, instanceColor.setHex(color).offsetHSL(0, 0, lightness));
}

function finishInstances(mesh: THREE.InstancedMesh, count: number): void {
	mesh.count = count;
	mesh.visible = count > 0;
	mesh.computeBoundingSphere();
	mesh.instanceMatrix.needsUpdate = true;
	if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
}
