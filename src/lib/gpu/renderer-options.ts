/** Construction options, frame measurements and defaults shared by CityRenderer and its stage. */

import {
	ACESFilmicToneMapping,
	AgXToneMapping,
	NoToneMapping,
	PCFShadowMap,
	WebGPURenderer
} from 'three/webgpu';
import type { Vec3 } from '../sim/ports.ts';
import { isPlainRecord, validateNumber } from '../sim/value-validation.ts';

/** Directional sun settings. Angles are in radians and lengths are in meters. */
export interface SunSpec {
	/** RGB color in [0, 0xffffff]. */
	readonly color?: number;
	/** Nonnegative light intensity. */
	readonly intensity?: number;
	/** Bearing from +Z toward +X. */
	readonly azimuth?: number;
	/** Angle above the horizon, in [-π/2, π/2]. */
	readonly elevation?: number;
	/** Requested light-to-target distance. The shadow fit can move the light farther away. */
	readonly distance?: number;
	/** Initial target height. The window recenters the light and target together when fitted. */
	readonly targetY?: number;
	/** Initial world position in meters. Overrides the polar pose. */
	readonly position?: Vec3;
}

interface HemiColors {
	/** Upper hemisphere RGB color. */
	readonly skyColor?: number;
	/** Lower hemisphere RGB color. */
	readonly groundColor?: number;
}

/** Optional stage inputs. Omitted values retain the standard renderer stage. */
export interface StageSpec {
	/** Key light and its pose. */
	readonly sun?: SunSpec;
	/** Primary hemisphere light with RGB colors and nonnegative intensity. */
	readonly hemi?: HemiColors & Pick<SunSpec, 'intensity'>;
	/** Adds a second hemisphere light with RGB colors, nonnegative intensity and world position. */
	readonly bounce?: Pick<SunSpec, 'color' | 'intensity' | 'position'> &
		Pick<HemiColors, 'groundColor'>;
	/** Directional fill with RGB color, nonnegative intensity and world position. False disables it. */
	readonly rim?: Pick<SunSpec, 'color' | 'intensity' | 'position'> | false;
	/** Output tone mapper. Defaults to ACES. */
	readonly toneMapping?: 'aces' | 'agx' | 'none';
	/** Positive exposure multiplier. Defaults to 1.05. */
	readonly exposure?: number;
	/** Positive integer width and height in texels. Defaults to 4096. */
	readonly shadowMapSize?: number;
	/** Finite normalized depth offset. */
	readonly shadowBias?: number;
	/** Nonnegative world-space normal offset in meters. Omit for texel-scaled bias. */
	readonly shadowNormalBias?: number;
	/** RGB clear color. Null leaves the scene background unset. */
	readonly background?: number | null;
	/** Linear fog with 0 ≤ near < far (meters). Color defaults to the background. False disables it. */
	readonly fog?: { readonly color?: number; readonly near?: number; readonly far?: number } | false;
	/** Show the fallback plane and grid when terrain is absent. Defaults to true. */
	readonly ground?: boolean;
}

/** Stage inputs that `CityRenderer.setStage()` changes live. */
export type LiveStageSpec = Pick<StageSpec, 'sun' | 'background' | 'fog' | 'exposure'>;

/** Sizing, canvas ownership and streaming settings at renderer construction. */
export interface CityRendererOptions {
	/** Streaming radius in meters. Zero or null (default) selects the finite terrain crop. */
	readonly horizon?: number | null;
	/** Caller-owned canvas. If omitted, the renderer creates one. */
	readonly canvas?: HTMLCanvasElement;
	/** Initial sizing reference and mount target for a created canvas. */
	readonly container?: HTMLElement;
	/** Enables multisampling at construction. Defaults to true. */
	readonly antialias?: boolean;
	/** Device pixels per CSS pixel. Automatic selection is capped at two. */
	readonly pixelRatio?: number;
	/** Stage overrides applied at construction; see `setSun()` and `setStage()` for live edits. */
	readonly stage?: StageSpec;
}

/** Measurements of the most recently submitted frame. */
export interface RenderStats {
	/** Draw calls submitted in the last frame. */
	readonly drawCalls: number;
	/** CPU milliseconds spent synchronizing and submitting the frame, excluding GPU completion. */
	readonly frameMs: number;
}

/** Pixel ratio cap, fallback CSS pixels, clear color, exposure multiplier and fog distances in meters. */
export const defaults = {
	maxPixelRatio: 2,
	canvasWidth: 800,
	canvasHeight: 600,
	background: 0xc9d3dc,
	exposure: 1.05,
	fogNear: 70,
	fogFar: 180,
	sunOffset: [30, 45, 25]
} as const;
const LIVE_STAGE_KEYS = new Set(['sun', 'background', 'fog', 'exposure']);
const toneMappings = { aces: ACESFilmicToneMapping, agx: AgXToneMapping, none: NoToneMapping };

/** Validates construction inputs before allocating a backend or mounting a canvas. */
export function configureRenderer(options: CityRendererOptions): WebGPURenderer {
	const { canvas, antialias = true, stage } = options;
	const pixelRatio =
		options.pixelRatio === undefined
			? Math.min(window.devicePixelRatio || 1, defaults.maxPixelRatio)
			: options.pixelRatio;
	if (!Number.isFinite(pixelRatio) || pixelRatio <= 0)
		throw new RangeError('pixelRatio must be finite and positive');
	if (typeof antialias !== 'boolean') throw new RangeError('antialias must be a boolean');
	if (stage !== undefined) validateStage(stage);
	const renderer = new WebGPURenderer({ canvas, antialias });
	renderer.setPixelRatio(pixelRatio);
	renderer.shadowMap.enabled = true;
	renderer.shadowMap.type = PCFShadowMap;
	renderer.toneMapping = toneMappings[stage?.toneMapping ?? 'aces'];
	return renderer;
}

/** Checks individual sun fields without checking `position` against a default target. */
export function validateSunFields(sun: SunSpec): void {
	if (sun === undefined) throw new RangeError('stage.sun must be an object');
	checkLight('sun', sun);
	checkNumber('sun.azimuth', sun.azimuth);
	checkNumber('sun.elevation', sun.elevation, -Math.PI / 2, Math.PI / 2);
	checkPositive('sun.distance', sun.distance);
	checkNumber('sun.targetY', sun.targetY);
}

/** Checks a complete sun input before applying its pose or intensity. */
export function validateSun(sun: SunSpec): void {
	validateSunFields(sun);
	if (!sun.position) return;
	const [x, y, z] = sun.position;
	const squareDistance = x ** 2 + (y - (sun.targetY ?? 0)) ** 2 + z ** 2;
	checkPositive('sun.position distance from target', squareDistance);
}

/** Checks a live stage patch and rejects inputs that are fixed at construction. */
export function validateLiveStage(patch: LiveStageSpec): void {
	checkObject('stage', patch);
	for (const key of Object.keys(patch)) {
		if (!LIVE_STAGE_KEYS.has(key)) throw new RangeError(`stage.${key} cannot change live`);
	}
	const { sun, ...look } = patch;
	validateStage(look);
	if (sun !== undefined) validateSunFields(sun);
}

function validateStage(stage: StageSpec): void {
	checkObject('stage', stage);
	const { sun, hemi, bounce, rim, fog, toneMapping, ground } = stage;
	if (sun !== undefined) validateSun(sun);
	checkLight('hemi', hemi);
	checkLight('bounce', bounce);
	if (rim !== false) checkLight('rim', rim);
	if (stage.background !== null) checkColor('background', stage.background);
	if (fog !== undefined && fog !== false) validateFog(fog);
	if (
		toneMapping !== undefined &&
		(typeof toneMapping !== 'string' || !Object.hasOwn(toneMappings, toneMapping))
	)
		throw new RangeError('stage.toneMapping must be aces, agx or none');
	if (ground !== undefined && typeof ground !== 'boolean')
		throw new RangeError('stage.ground must be boolean');
	checkPositive('exposure', stage.exposure);
	checkPositive('shadowMapSize', stage.shadowMapSize);
	if (stage.shadowMapSize !== undefined && !Number.isSafeInteger(stage.shadowMapSize))
		throw new RangeError('stage.shadowMapSize must be a positive integer');
	checkNumber('shadowBias', stage.shadowBias);
	checkNumber('shadowNormalBias', stage.shadowNormalBias, 0);
}

function validateFog(fog: Exclude<StageSpec['fog'], false | undefined>): void {
	checkObject('stage.fog', fog);
	checkColor('fog.color', fog.color);
	checkNumber('fog.near', fog.near, 0);
	checkNumber('fog.far', fog.far, 0);
	if ((fog.near ?? defaults.fogNear) >= (fog.far ?? defaults.fogFar))
		throw new RangeError('stage.fog.far must be greater than stage.fog.near');
}

function checkLight(name: string, light?: SunSpec & HemiColors): void {
	if (light === undefined) return;
	checkObject(`stage.${name}`, light);
	checkColor(`${name}.color`, light.color);
	checkColor(`${name}.skyColor`, light.skyColor);
	checkColor(`${name}.groundColor`, light.groundColor);
	checkNumber(`${name}.intensity`, light.intensity, 0);
	const { position } = light;
	if (position === undefined) return;
	if (
		!Array.isArray(position) ||
		position.length !== 3 ||
		!Array.from(position).every(Number.isFinite)
	)
		throw new RangeError(`stage.${name}.position must contain three finite coordinates`);
}

function checkObject(name: string, value: unknown): void {
	if (!isPlainRecord(value)) throw new RangeError(`${name} must be a plain object`);
}
function checkNumber(name: string, value?: number, min = -Infinity, max = Infinity): void {
	if (value !== undefined) validateNumber(`stage.${name}`, value, { type: 'number', min, max });
}
function checkPositive(name: string, value?: number): void {
	if (value !== undefined && (!Number.isFinite(value) || value <= 0))
		throw new RangeError(`stage.${name} must be finite and positive`);
}
function checkColor(name: string, value?: number): void {
	if (value !== undefined && (!Number.isInteger(value) || value < 0 || value > 0xffffff))
		throw new RangeError(`stage.${name} must be an RGB integer in [0, 0xffffff]`);
}
