/** Builds the renderer backend, canvas mount, scene, lighting and fallback ground. */

import * as THREE from 'three/webgpu';

export type Disposable = THREE.BufferGeometry | THREE.Material | THREE.DirectionalLight;

interface CanvasSize {
	/** Fallback drawing surface in CSS pixels for a container without layout. */
	readonly width: number;
	readonly height: number;
}

interface FogRange {
	/** Linear fog start and end in meters from the camera. */
	readonly near: number;
	readonly far: number;
}

interface StageGroup {
	/** Objects attached to the renderer's scene. */
	readonly group: THREE.Group;
	/** Resources the renderer must dispose with the stage. */
	readonly disposables: readonly Disposable[];
}

/** Static stage colors, lighting, shadow map dimensions and guide measurements in meters. */
export const defaults = {
	background: 0xc9d3dc,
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
	}
} as const;

/** Selects the backend and stage lighting settings once at construction. */
export function configureRenderer(
	canvas: HTMLCanvasElement | undefined,
	antialias: boolean,
	pixelRatio: number,
	exposure: number
): THREE.WebGPURenderer {
	if (!Number.isFinite(pixelRatio) || pixelRatio <= 0)
		throw new RangeError('pixelRatio must be finite and positive');
	if (typeof antialias !== 'boolean') throw new RangeError('antialias must be a boolean');
	const renderer = new THREE.WebGPURenderer({ canvas, antialias });
	renderer.setPixelRatio(pixelRatio);
	renderer.shadowMap.enabled = true;
	renderer.shadowMap.type = THREE.PCFShadowMap;
	renderer.toneMapping = THREE.ACESFilmicToneMapping;
	renderer.toneMappingExposure = exposure;
	return renderer;
}

/** Adopts the container's size. Returns it only when the generated canvas was appended to it. */
export function mountCanvas(
	renderer: THREE.WebGPURenderer,
	container: HTMLElement | undefined,
	generated: boolean,
	fallback: CanvasSize
): HTMLElement | undefined {
	renderer.domElement.style.display = 'block';
	if (!container) return;
	renderer.setSize(
		container.clientWidth || fallback.width,
		container.clientHeight || fallback.height
	);
	if (!generated) return;
	container.appendChild(renderer.domElement);
	return container;
}

/** Assembles the static stage around the caller's draws and lists what to dispose with it. */
export function buildScene(
	ground: StageGroup,
	blocks: THREE.Mesh,
	fog: FogRange
): {
	/** Static stage (A8). The caller owns the renderer and the instance draw. */
	readonly scene: THREE.Scene;
	/** Resources released once by CityRenderer.dispose(). */
	readonly disposables: readonly Disposable[];
} {
	const scene = new THREE.Scene();
	scene.background = new THREE.Color(defaults.background);
	scene.fog = new THREE.Fog(defaults.background, fog.near, fog.far);
	const lights = buildLights();
	scene.add(lights.group, ground.group, blocks);
	const disposables: Disposable[] = [...lights.disposables, ...ground.disposables];
	return { scene, disposables: disposables.concat(blocks.geometry, blocks.material) };
}

/** Builds static lighting. Disposing the directional lights frees their shadow maps. */
function buildLights(): StageGroup {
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
