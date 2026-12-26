/** Builds the scene, lighting and fallback ground owned by CityRenderer. */

import { color, shadow, uniformFlow } from 'three/tsl';
import * as THREE from 'three/webgpu';
import type { PavingMaterial } from './paving-material.ts';
import {
	type CityRendererOptions,
	defaults as rendererDefaults,
	type StageSpec
} from './renderer-options.ts';
import { attachSmoothShadow } from './shadow-filter.ts';
import { aimSun } from './sun-shadow-window.ts';

/** Stage-owned resources released by CityRenderer. */
export interface Disposable {
	dispose(): void;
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

/** Adopts the container's size and returns the parent only for a generated canvas. */
export function mountCanvas(
	renderer: THREE.WebGPURenderer,
	options: CityRendererOptions
): HTMLElement | undefined {
	const { container, canvas } = options;
	renderer.domElement.style.display = 'block';
	if (!container) return;
	renderer.setSize(
		container.clientWidth || rendererDefaults.canvasWidth,
		container.clientHeight || rendererDefaults.canvasHeight
	);
	if (canvas) return;
	container.appendChild(renderer.domElement);
	return container;
}

/** Assembles the static stage (A8) and lists what the caller must dispose with it. */
export function buildScene(ground: StageGroup, stage: StageSpec = {}) {
	const scene = new THREE.Scene();
	const background = stage.background === undefined ? defaults.background : stage.background;
	if (background !== null) scene.background = new THREE.Color(background);
	const fog = stage.fog;
	if (fog !== false) {
		scene.fog = new THREE.Fog(
			fog?.color ?? background ?? defaults.background,
			fog?.near ?? rendererDefaults.fogNear,
			fog?.far ?? rendererDefaults.fogFar
		);
	}
	const lights = buildLights(stage);
	scene.add(lights.group, lights.sun.target, ground.group);
	return { scene, sun: lights.sun, disposables: [...lights.disposables, ...ground.disposables] };
}

/** Builds the primary sun and its orthographic shadow map with the default PCF filter. */
function buildSun(stage: StageSpec): THREE.DirectionalLight {
	const light = defaults.light;
	const sun = new THREE.DirectionalLight(light.sunColor, light.sunIntensity);
	aimSun(sun, stage.sun);
	sun.castShadow = true;
	const resolution = stage.shadowMapSize ?? light.shadowResolution;
	sun.shadow.mapSize.set(resolution, resolution);
	sun.shadow.bias = stage.shadowBias ?? light.shadowBias;
	sun.shadow.normalBias = stage.shadowNormalBias ?? light.shadowNormalBias;
	const camera = sun.shadow.camera;
	camera.near = light.shadowNear;
	camera.far = light.shadowFar;
	camera.left = camera.bottom = -light.shadowExtent;
	camera.right = camera.top = light.shadowExtent;
	attachSmoothShadow(sun);
	return sun;
}

/** Builds static lighting. Disposing the directional lights frees their shadow maps. */
function buildLights(stage: StageSpec): StageGroup & { readonly sun: THREE.DirectionalLight } {
	const light = defaults.light;
	const { hemi, bounce, rim } = stage;
	const hemisphere = new THREE.HemisphereLight(
		hemi?.skyColor ?? light.sky,
		hemi?.groundColor ?? light.ambientGround,
		hemi?.intensity ?? light.ambientIntensity
	);
	const sun = buildSun(stage);
	const sunShadow = shadow(sun);
	// A PCF comparison uses implicit derivatives, including at the shadow frustum edge.
	Object.assign(sun.shadow, { shadowNode: uniformFlow(sunShadow) });
	const group = new THREE.Group().add(hemisphere, sun);
	const disposables: Disposable[] = [sunShadow, sun];
	if (rim !== false) {
		const fill = new THREE.DirectionalLight(
			rim?.color ?? light.rimColor,
			rim?.intensity ?? light.rimIntensity
		);
		fill.position.set(...(rim?.position ?? light.rimPosition));
		group.add(fill);
		disposables.push(fill);
	}
	if (bounce) {
		const fill = new THREE.HemisphereLight(
			bounce.color ?? light.sky,
			bounce.groundColor ?? light.ambientGround,
			bounce.intensity ?? light.ambientIntensity
		);
		if (bounce.position) fill.position.set(...bounce.position);
		group.add(fill);
	}
	return { group, sun, disposables };
}

interface FlatGround extends StageGroup {
	/** Reuses the fallback plane. Its original guide returns when Paths is removed. */
	sync(visible: boolean, paving?: PavingMaterial): void;
}

/** Builds one reusable ground plane and guide. The stage owns their geometry and materials. */
export function buildGround(enabled = true): FlatGround {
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
	group.visible = enabled;
	return {
		group,
		sync: groundSync(group, plane, guide, enabled),
		disposables: [geometry, material, guide.geometry, guide.material]
	};
}

function groundSync(
	group: THREE.Group,
	plane: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshStandardNodeMaterial>,
	guide: THREE.GridHelper,
	enabled: boolean
) {
	let active: PavingMaterial | undefined;
	return (visible: boolean, paving?: PavingMaterial) => {
		group.visible = enabled && visible;
		const next = group.visible ? paving : undefined;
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
