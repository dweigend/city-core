/** Opaque Brutalist panes: a reflected horizon, or a live mix of daylight panes and rooms (A8). */

import {
	cameraPosition,
	Fn,
	float,
	fwidth,
	hash,
	If,
	mix,
	normalWorldGeometry,
	positionWorld,
	smoothstep,
	uv,
	varying,
	vec2,
	vec3
} from 'three/tsl';
import { MeshBasicNodeMaterial, type Node } from 'three/webgpu';
import { meta } from './facade-shading.ts';
import { seam } from './facade-surface.ts';

type Scalar = Node<'float'>;
type Vec2 = Node<'vec2'>;
type Vec3 = Node<'vec3'>;

/** Live glazing uniforms: lit fraction in [0, 0.3] and mode (0 opaque, 1 mixed). */
export interface GlazingUniforms {
	readonly glow: Scalar;
	readonly glass: Scalar;
}

/** Target distance between mullions, in meters. */
const LIGHT_WIDTH = 1.2;
/** Share of panes that mirror the bright sky. */
const DAYLIGHT = 0.42;
/** Room height and depth of the recessed interiors, in meters. */
const ROOM = { height: 3.4, depth: 5.2 } as const;
const UNLIT = vec3(0.025, 0.026, 0.025);
/** Approximate 3000 K in linear RGB, added over a neutral unlit interior. */
const LAMP = vec3(0.092, 0.041, 0.017);
const BAR = vec3(0.043, 0.034, 0.025);

/**
 * Shared linear-radiance pane shading for standalone panes and merged instance streams.
 *
 * @param pixel - `fwidth(uv())`, taken by the caller in uniform control flow above any branch.
 */
export function brutalistGlassColor({ glow, glass }: GlazingUniforms, pixel: Vec2): Vec3 {
	const ray = varying(cameraPosition.sub(positionWorld), 'brutalistPaneRay');
	const view = ray.normalize().toVar();
	const normal = varying(normalWorldGeometry, 'brutalistPaneNormal');
	const facing = normal.dot(view).max(0).toVar();
	const grazing = facing.oneMinus().toVar();
	const squared = grazing.mul(grazing).toVar();
	const fresnel = squared.mul(squared).mul(grazing).mul(0.96).add(0.04).toVar();
	const horizon = view.y.mul(-3.2).add(0.48).clamp().toVar();
	const reflected = mix(vec3(0.063, 0.073, 0.08), vec3(0.26, 0.3, 0.35), horizon);
	const pane = reflected.toVar();
	If(glass.lessThan(0.5), () => {
		pane.assign(mix(interior(glow, view.y, facing), pane, fresnel));
	}).Else(() => {
		pane.assign(mixedPane(pane, { glow, pixel, rayY: view.y, facing, fresnel, horizon }));
	});
	return pane;
}

/** Creates an opaque pane sharing the caller's live A8 uniforms. */
export function createBrutalistGlass(uniforms: GlazingUniforms): MeshBasicNodeMaterial {
	const material = new MeshBasicNodeMaterial({ name: 'brutalist-glass' });
	material.lights = false;
	material.colorNode = Fn(({ material }) => {
		if ('isShadowPassMaterial' in material && material.isShadowPassMaterial) return vec3(0);
		return brutalistGlassColor(uniforms, fwidth(uv()).toVar());
	})();
	return material;
}

function interior(glow: Scalar, rayY: Scalar, facing: Scalar): Vec3 {
	const storey = uv().y.toVar();
	const phase = storey.fract().toVar();
	const floorClearance = rayY.lessThan(0).select(phase.oneMinus(), phase);
	const pitch = meta.z.mul(-0.035).add(1.3);
	const depth = facing.mul(floorClearance).mul(pitch.sub(rayY.abs()));
	const shade = depth.clamp().mul(0.38).add(0.53);
	const group = storey.floor().mul(0.1).add(meta.w).fract();
	const lit = glow.greaterThan(group).toFloat();
	return UNLIT.add(LAMP.mul(lit)).mul(shade);
}

interface PaneOptics {
	readonly glow: Scalar;
	readonly pixel: Vec2;
	readonly rayY: Scalar;
	readonly facing: Scalar;
	readonly fresnel: Scalar;
	readonly horizon: Scalar;
}

/** One hash per bay and storey picks a sky pane or a room; bars cover every cell boundary. */
function mixedPane(reflected: Vec3, optics: PaneOptics): Vec3 {
	const { glow, pixel, rayY, facing, fresnel, horizon } = optics;
	// Integers settle in the vertex stage, so interpolation cannot flip a cell between pixels.
	const pitch = meta.z.max(0.1);
	const lights = pitch.div(LIGHT_WIDTH).round().max(1);
	const layout = varying(vec2(lights.div(pitch), meta.w.mul(4096).floor()), 'brutalistPaneLayout');
	const bay = varying(uv().x.div(pitch), 'brutalistPaneBay');
	const cell = bay.floor().add(uv().y.floor().add(64).mul(521)).add(layout.y.round().mul(7));
	const roll = hash(cell).toVar();
	const blur = smoothstep(0.3, 0.8, pixel.y.max(pixel.x.mul(0.25)));
	const daylight = mix(roll.lessThan(DAYLIGHT).toFloat(), DAYLIGHT, blur).toVar();
	const lit = mix(glow.greaterThan(roll.mul(37).fract()).toFloat(), glow, blur);
	const room = UNLIT.add(LAMP.mul(lit)).mul(roomShade(rayY, facing));
	const sky = mix(vec3(0.2, 0.23, 0.25), vec3(0.44, 0.52, 0.6), horizon);
	const mirror = mix(fresnel, fresnel.mul(0.3).add(0.7), daylight);
	const pane = mix(room, mix(reflected, sky, daylight), mirror);
	return mix(pane, BAR, glazingBars(pixel, layout.x));
}

/** Darkens floor and ceiling with the distance a view ray travels before it meets them. */
function roomShade(rayY: Scalar, facing: Scalar): Scalar {
	const phase = uv().y.fract();
	const clearance = rayY.lessThan(0).select(phase.oneMinus(), phase).mul(ROOM.height);
	const travel = clearance.mul(facing).div(rayY.abs().max(0.02).mul(ROOM.depth));
	return mix(float(1.15), float(0.42), travel.clamp());
}

/** Mullions at an equal division of the bay; per storey one transom and the slab edge. */
function glazingBars(pixel: Vec2, rate: Scalar): Scalar {
	const mullions = seam(uv().x.mul(rate), pixel.x.mul(rate), 1, 0.05);
	const transom = seam(uv().y.add(0.3), pixel.y, 1, 0.018);
	const slab = seam(uv().y, pixel.y, 1, 0.07);
	return mullions.max(transom).max(slab);
}
