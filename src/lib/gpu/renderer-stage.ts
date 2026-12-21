/** Builds the renderer backend, canvas mount, scene, lighting and fallback ground. */

import { color, shadow, uniformFlow } from 'three/tsl';
import * as THREE from 'three/webgpu';
import type { PavingMaterial } from './paving-material.ts';
import { attachSmoothShadow } from './shadow-filter.ts';

/** Stage-owned resources released by CityRenderer. */
export type Disposable =
	| THREE.BufferGeometry
	| THREE.Material
	| THREE.DirectionalLight
	| { dispose(): void };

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
		shadowResolution: 4096,
		shadowExtent: 40,
		shadowNear: 1,
		shadowFar: 140,
		shadowBias: -0.00015,
		shadowNormalBias: 0.02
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
	fog: FogRange
): {
	/** Static stage (A8). The caller owns the renderer and stage overlays. */
	readonly scene: THREE.Scene;
	/** Primary shadow-casting directional sun light for structural frustum fitting. */
	readonly sun: THREE.DirectionalLight;
	/** Resources released once by CityRenderer.dispose(). */
	readonly disposables: readonly Disposable[];
} {
	const scene = new THREE.Scene();
	scene.background = new THREE.Color(defaults.background);
	scene.fog = new THREE.Fog(defaults.background, fog.near, fog.far);
	const lights = buildLights();
	scene.add(lights.group, lights.sun.target, ground.group);
	return {
		scene,
		sun: lights.sun,
		disposables: [...lights.disposables, ...ground.disposables]
	};
}

/** Builds static lighting. Disposing the directional lights frees their shadow maps. */
function buildLights(): StageGroup & { readonly sun: THREE.DirectionalLight } {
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
	sun.shadow.normalBias = light.shadowNormalBias;
	attachSmoothShadow(sun);
	const sunShadow = shadow(sun);
	// A PCF comparison uses implicit derivatives, including at the shadow frustum edge.
	Object.assign(sun.shadow, { shadowNode: uniformFlow(sunShadow) });
	const shadowCamera = sun.shadow.camera;
	shadowCamera.near = light.shadowNear;
	shadowCamera.far = light.shadowFar;
	shadowCamera.left = -light.shadowExtent;
	shadowCamera.right = light.shadowExtent;
	shadowCamera.top = light.shadowExtent;
	shadowCamera.bottom = -light.shadowExtent;

	const rim = new THREE.DirectionalLight(light.rimColor, light.rimIntensity);
	rim.position.set(...light.rimPosition);
	return {
		group: new THREE.Group().add(hemisphere, sun, rim),
		sun,
		disposables: [sunShadow, sun, rim]
	};
}

interface FlatGround extends StageGroup {
	/** Reuses the fallback plane. Its original guide returns when Paths is removed. */
	sync(visible: boolean, paving?: PavingMaterial): void;
}

/** Builds one reusable ground plane and guide. The stage owns their geometry and materials. */
export function buildGround(): FlatGround {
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
	const group = new THREE.Group().add(plane, guide);
	return {
		group,
		sync: groundSync(group, plane, guide),
		disposables: [geometry, material, guide.geometry, guide.material]
	};
}

function groundSync(
	group: THREE.Group,
	plane: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshStandardNodeMaterial>,
	guide: THREE.GridHelper
) {
	let active: PavingMaterial | undefined;
	return (visible: boolean, paving?: PavingMaterial) => {
		group.visible = visible;
		const next = visible ? paving : undefined;
		const scale = Math.max(1, (next?.extent ?? 0) / defaults.ground.size);
		plane.scale.set(scale, scale, 1);
		if (next === active) return;
		active = next;
		guide.visible = !next;
		plane.material.colorNode = next?.ground(color(defaults.ground.color).rgb) ?? null;
		plane.material.fog = !next;
		plane.material.needsUpdate = true;
	};
}
