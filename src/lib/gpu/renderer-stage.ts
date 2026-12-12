// Builds the preview lighting, ground, and instanced placeholder meshes.

import * as THREE from 'three/webgpu';

export type Disposable = THREE.BufferGeometry | THREE.Material;
export type Boxes = THREE.InstancedMesh<THREE.BoxGeometry, THREE.MeshStandardNodeMaterial>;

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
	blocks: {
		roughness: 0.65,
		metalness: 0.1,
		lightnessSpread: 0.08
	}
} as const;

const PALETTE = [0xd8c3a5, 0x8e9aaf, 0xc87d65, 0x7393a7, 0xb5b8a3];
const instanceColor = new THREE.Color();

export function buildLights(): THREE.Group {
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
	return new THREE.Group().add(hemisphere, sun, rim);
}

export function buildGround(): { group: THREE.Group; disposables: Disposable[] } {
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

export function writeInstance(
	mesh: THREE.InstancedMesh,
	index: number,
	transform: THREE.Object3D,
	nextRandom: () => number
): void {
	transform.updateMatrix();
	mesh.setMatrixAt(index, transform.matrix);
	const color = PALETTE[Math.floor(nextRandom() * PALETTE.length)];
	const lightness = (nextRandom() - 0.5) * defaults.blocks.lightnessSpread;
	mesh.setColorAt(index, instanceColor.setHex(color).offsetHSL(0, 0, lightness));
}

export function finishInstances(mesh: THREE.InstancedMesh, count: number): void {
	mesh.count = count;
	mesh.visible = count > 0;
	mesh.instanceMatrix.needsUpdate = true;
	if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
}
