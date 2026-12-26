/** Lights and frames the Brutalist studies in the shared viewport and owns its diagnostic materials. */

import type { GUI } from 'three/addons/libs/lil-gui.module.min.js';
import {
	cameraPosition,
	Fn,
	fwidth,
	mix,
	output,
	positionWorld,
	smoothstep,
	texture,
	vec2,
	vec3,
	vec4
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
import type { BrutalistParams, CityRenderer, StageSpec } from '#lib';
import type { CityTemplate } from '../../viewport-template.ts';
import { blockPoses, type StudyPose, volumePoses } from './brutalist-poses.ts';
import type { StudyVolume } from './brutalist-volumes.ts';

const degrees = Math.PI / 180;
const sunAzimuth = {
	monolith: -17,
	pleat: -40,
	hypar: -60,
	continua: -47,
	overhang: -33,
	isostatic: -33,
	cobogo: -38,
	fabric: -52,
	acoustic: -47,
	origami: -55,
	quasicrystal: -44,
	foam: -36,
	trabecular: -49,
	solar: -28,
	carved: -58,
	ziggurat: -42,
	metabolist: -50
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
export type CameraName = (typeof cameraNames)[number] | (typeof campusCameras)[number];

/** Available camera poses. */
export const cameraNames = ['Hero', 'Close-up 10 m', 'Aerial', 'Rear', 'Street-Row'] as const;

/** Overview and street-height poses shown for Campus-100. */
export const campusCameras = ['Campus Overview', 'Campus Street'] as const;

const campusPoses = {
	'Campus Overview': { eye: [110, 285, 150], target: [0, 0, 0], fov: 57 },
	'Campus Street': { eye: [2, 2.8, 92], target: [-3, 5.7, 30], fov: 56 }
} as const satisfies Record<(typeof campusCameras)[number], StudyPose>;

/** Reframes the viewport using a study-specific pose, in meters and degrees. */
export function frameBrutalist(
	{ camera, controls }: Pick<CityTemplate, 'camera' | 'controls'>,
	volume: StudyVolume,
	view: CameraName
): void {
	const campus = volume === 'campus-100';
	const pose = campus
		? campusPoses[view === 'Campus Street' ? view : 'Campus Overview']
		: singlePose(volume, view);
	camera.position.fromArray(pose.eye);
	camera.fov = pose.fov;
	camera.far = campus ? 950 : 400;
	camera.updateProjectionMatrix();
	controls.target.fromArray(pose.target);
	controls.update();
}

function singlePose(volume: StudyVolume, view: CameraName): StudyPose {
	if (view === 'Campus Overview' || view === 'Campus Street') view = 'Hero';
	return volumePoses[volume]?.[view] ?? blockPoses[view];
}

/** Controls and releases the surfaces mounted in the renderer's three.js scene. */
interface BrutalistStage {
	/** Switches the avenue bands and distant haze on for the campus. */
	setCampus(campus: boolean): void;
	/** Detaches and releases the stage surfaces and mode materials. */
	dispose(): void;
}

/** Attaches the forecourt, sky and View mode control to a live viewport. */
export function mountBrutalistStage(renderer: CityRenderer, gui: GUI): BrutalistStage {
	const scene = renderer.threeScene;
	// A conservative filter closes sub-texel gaps where a reveal meets its sill.
	scene.traverse((object) => {
		if (object instanceof DirectionalLight && object.castShadow) {
			Object.assign(object.shadow, { filterNode: contactFilter });
		}
	});
	const stagePaving = forecourtMaterial(renderer, false);
	const campusPaving = forecourtMaterial(renderer, true);
	const court = new Mesh(new PlaneGeometry(680, 680).rotateX(-Math.PI / 2), stagePaving);
	court.position.y = -0.003;
	court.receiveShadow = true;
	court.renderOrder = 5;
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
			scene.overrideMaterial = materials[view];
			court.visible = sky.visible = view !== 'silhouette';
		});
	function setCampus(active: boolean): void {
		court.material = active ? campusPaving : stagePaving;
		sky.scale.setScalar(active ? 2.5 : 1);
	}
	return { setCampus, dispose };

	function dispose(): void {
		if (!court.parent) return;
		scene.overrideMaterial = null;
		scene.remove(court, sky);
		court.geometry.dispose();
		sky.geometry.dispose();
		for (const material of [stagePaving, campusPaving, sky.material, clay, silhouette])
			material.dispose();
	}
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

function forecourtMaterial(renderer: CityRenderer, campus: boolean): MeshLambertNodeMaterial {
	const material = new MeshLambertNodeMaterial({
		name: 'monograph-forecourt',
		allowOverride: false
	});
	const paving = positionWorld.xz.add(0.41);
	const joint = paving.div(3.6).add(0.5).fract().sub(0.5).abs().mul(3.6);
	const pixel = fwidth(paving);
	const cover = smoothstep(0.005, pixel.max(0.001).add(0.005), joint).oneMinus();
	const fade = smoothstep(0.08, 0.3, pixel.length()).oneMinus();
	const slabs = vec3(0.31, 0.305, 0.29).mul(cover.x.max(cover.y).mul(fade).mul(-0.19).add(1));
	material.colorNode = campus ? slabs.mul(avenueTone()) : slabs;
	material.receivedShadowPositionNode = renderer.shadowReceiver.positionNode();
	if (campus) {
		const ray = positionWorld.xz.sub(cameraPosition.xz);
		const haze = smoothstep(200 ** 2, 320 ** 2, ray.dot(ray));
		material.outputNode = vec4(mix(output.rgb, vec3(0.293, 0.327, 0.365), haze), output.a);
	}
	return material;
}

function avenueTone() {
	const fromAxis = positionWorld.xz.abs();
	const crossing = fromAxis.x.min(fromAxis.y);
	const frontage = smoothstep(4.5, 5.1, crossing).max(
		smoothstep(98, 108, fromAxis.x.max(fromAxis.y))
	);
	return mix(0.64, 1, frontage);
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
