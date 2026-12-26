/** Lights and frames the Brutalist studies in the shared viewport and owns its diagnostic materials. */

import type { GUI } from 'three/addons/libs/lil-gui.module.min.js';
import {
	cameraPosition,
	Fn,
	fwidth,
	mix,
	positionWorld,
	smoothstep,
	texture,
	vec2,
	vec3
} from 'three/tsl';
import {
	BackSide,
	type DepthTexture,
	DirectionalLight,
	Mesh,
	MeshBasicNodeMaterial,
	MeshLambertNodeMaterial,
	type Node,
	PlaneGeometry,
	SphereGeometry
} from 'three/webgpu';
import type { BrutalistParams, CityRenderer, StageSpec, Vec3 } from '#lib';
import type { CityTemplate } from '../../viewport-template.ts';
import type { StudyVolume } from './brutalist-district.ts';

const degrees = Math.PI / 180;
const sunAzimuth = {
	monolith: -17,
	pleat: -40,
	hypar: -60,
	continua: -47,
	overhang: -33,
	isostatic: -33
};

/** Applies the light direction authored for the active architectural system. */
export function lightBrutalist(renderer: CityRenderer, system: BrutalistParams['system']): void {
	renderer.setSun({ ...monographStage.sun, azimuth: sunAzimuth[system] * degrees });
}

/** Stationary warm sun, cool upper fill and a warmer upward bounce. */
export const monographStage = {
	sun: { azimuth: -17 * degrees, elevation: 35 * degrees, color: 0xffeed9, intensity: 3.4 },
	hemi: { skyColor: 0xd4e1f3, groundColor: 0, intensity: 0.8 },
	bounce: { color: 0xf1d3ac, groundColor: 0, intensity: 0.37, position: [0, -1, 0] },
	rim: false,
	toneMapping: 'agx',
	exposure: 1.18,
	shadowMapSize: 3072,
	shadowBias: -0.00009,
	shadowNormalBias: 0.018,
	background: 0xf1f0eb,
	fog: false,
	ground: false
} as const satisfies StageSpec;

/** Named photograph from the Camera menu. */
export type CameraName = (typeof cameraNames)[number];

/** Available camera poses. */
export const cameraNames = ['Hero', 'Close-up 10 m', 'Aerial', 'Rear', 'Street-Row'] as const;

interface Pose {
	readonly eye: Vec3;
	readonly target: Vec3;
	readonly fov: number;
}

const blockPoses = {
	Hero: { eye: [32, 5, 46], target: [0, 10.1, 0], fov: 34 },
	'Close-up 10 m': { eye: [12, 8.3, 15.1], target: [6, 8.3, 7.1], fov: 37 },
	Aerial: { eye: [32, 34, 43], target: [0, 9.5, 0], fov: 34 },
	Rear: { eye: [-28, 12, -43], target: [0, 10, 0], fov: 35 },
	'Street-Row': { eye: [15, 5, 57], target: [0, 8, 0], fov: 35 }
} as const satisfies Record<CameraName, Pose>;

const volumePoses: Partial<Record<StudyVolume, Partial<Record<CameraName, Pose>>>> = {
	tower: {
		Hero: { eye: [46, 7, 75], target: [0, 21, 0], fov: 36 },
		'Close-up 10 m': { eye: [9, 8.3, 14], target: [3, 8.3, 6], fov: 37 },
		Aerial: { eye: [40, 56, 63], target: [0, 20, 0], fov: 36 },
		Rear: { eye: [-44, 13, -70], target: [0, 21, 0], fov: 36 }
	},
	'l-form': {
		Hero: { eye: [36, 16, 44], target: [0, 9.5, 0], fov: 35 },
		'Close-up 10 m': { eye: [-4, 8.3, 19], target: [-10, 8.3, 11], fov: 37 }
	},
	cylinder: { Hero: { eye: [32, 7, 46], target: [0, 11.6, 0], fov: 36 } },
	'street-row': {
		Hero: blockPoses['Street-Row'],
		Aerial: { eye: [28, 28, 55], target: [0, 8, 0], fov: 36 },
		Rear: { eye: [-15, 6, -57], target: [0, 8, 0], fov: 35 }
	}
};

/** Reframes the viewport using a study-specific pose, in meters and degrees. */
export function frameBrutalist(
	{ camera, controls }: Pick<CityTemplate, 'camera' | 'controls'>,
	volume: StudyVolume,
	view: CameraName
): void {
	const pose = volumePoses[volume]?.[view] ?? blockPoses[view];
	camera.position.fromArray(pose.eye);
	camera.fov = pose.fov;
	camera.updateProjectionMatrix();
	controls.target.fromArray(pose.target);
	controls.update();
}

/** Attaches the forecourt, sky and View mode control. Returns their disposer. */
export function mountBrutalistStage(renderer: CityRenderer, gui: GUI): () => void {
	const scene = renderer.threeScene;
	// A conservative filter closes sub-texel gaps where a reveal meets its sill.
	scene.traverse((object) => {
		if (object instanceof DirectionalLight && object.castShadow) {
			Object.assign(object.shadow, { filterNode: contactFilter });
		}
	});
	const court = forecourt(renderer);
	const sky = skyDome();
	const clay = new MeshLambertNodeMaterial({ name: 'monograph-clay' });
	clay.colorNode = vec3(0.68);
	clay.receivedShadowPositionNode = renderer.shadowReceiver.positionNode();
	const silhouette = new MeshBasicNodeMaterial({ color: 0, toneMapped: false });
	scene.add(court, sky);
	const materials = { standard: null, clay, silhouette };
	const state: { Mode: keyof typeof materials } = { Mode: 'standard' };
	gui
		.add(state, 'Mode', ['standard', 'clay', 'silhouette'])
		.onChange((view: keyof typeof materials) => {
			const cutout = view === 'silhouette';
			scene.overrideMaterial = materials[view];
			court.visible = sky.visible = !cutout;
		});
	return () => {
		if (!court.parent) return;
		scene.overrideMaterial = null;
		for (const surface of [court, sky]) {
			surface.removeFromParent();
			surface.material.dispose();
			surface.geometry.dispose();
		}
		clay.dispose();
		silhouette.dispose();
	};
}

const contactFilter = Fn((inputs: Readonly<Record<string, unknown>>) => {
	const depth = inputs.depthTexture as DepthTexture;
	const point = inputs.shadowCoord as Node<'vec3'>;
	const step = 0.9 / monographStage.shadowMapSize;
	const compare = (x: number, y: number) =>
		texture(depth, point.xy.add(vec2(x, y))).compare(point.z);
	const west = compare(-step, 0);
	const east = compare(step, 0);
	const south = compare(0, -step);
	const north = compare(0, step);
	return west.min(east).min(south.min(north));
});

function forecourt(renderer: CityRenderer): Mesh<PlaneGeometry, MeshLambertNodeMaterial> {
	const material = new MeshLambertNodeMaterial({
		name: 'monograph-forecourt',
		allowOverride: false
	});
	const paving = positionWorld.xz.add(0.41);
	const joint = paving.div(3.6).add(0.5).fract().sub(0.5).abs().mul(3.6);
	const pixel = fwidth(paving);
	const cover = smoothstep(0.005, pixel.max(0.001).add(0.005), joint).oneMinus();
	const fade = smoothstep(0.08, 0.3, pixel.length()).oneMinus();
	material.colorNode = vec3(0.31, 0.305, 0.29).mul(
		cover.x.max(cover.y).mul(fade).mul(-0.19).add(1)
	);
	material.receivedShadowPositionNode = renderer.shadowReceiver.positionNode();
	const mesh = new Mesh(new PlaneGeometry(680, 680).rotateX(-Math.PI / 2), material);
	mesh.position.y = -0.003;
	mesh.receiveShadow = true;
	mesh.renderOrder = 5;
	return mesh;
}

function skyDome(): Mesh<SphereGeometry, MeshBasicNodeMaterial> {
	const material = new MeshBasicNodeMaterial({
		side: BackSide,
		depthWrite: false,
		allowOverride: false
	});
	const direction = positionWorld.sub(cameraPosition).normalize();
	const altitude = smoothstep(-0.035, 0.88, direction.y).pow(0.59);
	material.colorNode = mix(vec3(0.3, 0.335, 0.375), vec3(0.045, 0.092, 0.17), altitude);
	const dome = new Mesh(new SphereGeometry(250, 24, 16), material);
	dome.renderOrder = 10;
	dome.frustumCulled = false;
	return dome;
}
