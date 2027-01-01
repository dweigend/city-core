/** Opaque Brutalist panes: a reflected horizon, or a live mix of daylight panes and deep rooms (A8). */

import {
	cameraPosition,
	Fn,
	float,
	fwidth,
	hash,
	If,
	luminance,
	mix,
	normalWorldGeometry,
	positionWorld,
	smoothstep,
	step,
	uv,
	varying,
	vec2,
	vec3
} from 'three/tsl';
import { MeshBasicNodeMaterial, type Node } from 'three/webgpu';
import { MaterialRole } from '../../sim/grammars/index.ts';
import { meta } from './facade-shading.ts';
import { seam } from './facade-surface.ts';
import type { RoleFinishes } from './role-finishes.ts';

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
const DAYLIGHT = 0.26;
/** Room height and depth of the recessed interiors, in meters. */
const ROOM = { height: 3.4, depth: 5.2 } as const;
/** Share of an authored pane color that shows even in the darkest room. */
const AMBIENT = 0.25;
const UNLIT = vec3(0.025, 0.026, 0.025);
/** Approximate 3000 K in linear RGB, added over a neutral unlit interior. */
const LAMP = vec3(0.092, 0.041, 0.017);
const BAR = vec3(0.026, 0.022, 0.018);
/** Daylit plaster of the rooms, and their lamps as a multiple of `LAMP`. */
const PLASTER = vec3(0.13, 0.122, 0.108);
const ROOM_LAMP = 5;
/** Shade of each room face, and the mean of a room that shrinks below its pixels. */
const FACE = { side: 0.72, back: 0.5, ceiling: 1.05, floor: 0.3, mean: 0.5 } as const;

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
		pane.assign(mixedPane(pane, { glow, pixel, ray: roomRay(normal, view), fresnel, horizon }));
	});
	return pane;
}

/** Authored `glass` keeps the light and dark of the unlit `pane`, so rooms and bars stay visible. */
export function tintedPane(pane: Vec3, finishes: RoleFinishes): Vec3 {
	return finishes.tint(MaterialRole.glass, pane, luminance(pane).add(AMBIENT));
}

/** Creates an opaque pane sharing the caller's live A8 uniforms and finishes. */
export function createBrutalistGlass(
	uniforms: GlazingUniforms,
	finishes: RoleFinishes
): MeshBasicNodeMaterial {
	const material = new MeshBasicNodeMaterial({ name: 'brutalist-glass' });
	material.lights = false;
	material.colorNode = Fn(({ material }) => {
		if ('isShadowPassMaterial' in material && material.isShadowPassMaterial) return vec3(0);
		return tintedPane(brutalistGlassColor(uniforms, fwidth(uv()).toVar()), finishes);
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
	/** Entering ray along the wall, up the pane and inward. */
	readonly ray: Vec3;
	readonly fresnel: Scalar;
	readonly horizon: Scalar;
}

/**
 * Turns a view ray around and into the orthonormal frame of a pane: `right = up × normal`, or world
 * X on a level pane, `normal × right` up the pane, and inward.
 */
function roomRay(normal: Vec3, view: Vec3): Vec3 {
	const level = normal.xz.dot(normal.xz).lessThan(1e-6);
	const right = level.select(vec3(1, 0, 0), vec3(normal.z, 0, normal.x.negate())).normalize();
	// The triple product spares a register for the second tangent.
	const up = right.dot(normal.cross(view));
	return vec3(right.dot(view).negate(), up, normal.dot(view).max(0));
}

/** One hash per bay and storey picks a sky pane or a room; bars cover every cell boundary. */
function mixedPane(reflected: Vec3, optics: PaneOptics): Vec3 {
	const { glow, pixel, ray, fresnel, horizon } = optics;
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
	const shade = mix(roomShade(vec2(bay.fract(), uv().y.fract()), ray, pitch), FACE.mean, blur);
	// Every lit room burns at its own warmth between a dim and a full lamp.
	const lamp = LAMP.mul(lit.mul(roll.mul(91).fract().add(0.5)).mul(ROOM_LAMP));
	const room = PLASTER.add(lamp).mul(shade);
	const sky = mix(vec3(0.2, 0.23, 0.25), vec3(0.44, 0.52, 0.6), horizon);
	const mirror = mix(fresnel, fresnel.mul(0.3).add(0.7), daylight);
	const pane = mix(room, mix(reflected, sky, daylight), mirror);
	return mix(pane, BAR, glazingBars(pixel, layout.x));
}

/**
 * Shades the first wall, floor, ceiling or back that a ray meets in the room behind one bay.
 *
 * Adapted from `city-reference/surface-interior-map.ts` after Joost van Dongen (2008), "Interior
 * Mapping: A New Technique for Rendering Realistic Buildings". The pane is the front of the room, so
 * its back lies at one distance, and the hit needs neither a texture lookup nor a branch.
 *
 * @param entry - Position on the pane as shares of the room, with y up.
 * @param ray - Direction into the room: along the wall, up and inward.
 */
function roomShade(entry: Vec2, ray: Vec3, width: Scalar): Scalar {
	const clearance = step(0, ray.xy).sub(entry).abs().mul(vec2(width, ROOM.height));
	const reach = clearance.div(ray.xy.abs().max(1e-3)).toVar();
	const back = float(ROOM.depth).div(ray.z.max(0.02));
	const level = ray.y.lessThan(0).select(float(FACE.floor), FACE.ceiling);
	const side = reach.y.lessThan(reach.x).select(level, FACE.side);
	const travel = reach.x.min(reach.y).div(back).toVar();
	const face = travel.lessThan(1).select(side, FACE.back);
	// Daylight falls off from the pane toward the back of the room.
	return face.mul(travel.clamp().mul(-0.55).add(1));
}

/** Dark mullions at an equal division of the bay; per storey one transom and the slab edge. */
function glazingBars(pixel: Vec2, rate: Scalar): Scalar {
	const mullions = seam(uv().x.mul(rate), pixel.x.mul(rate), 1, 0.06);
	const transom = seam(uv().y.add(1 / 3), pixel.y, 1, 0.02);
	const slab = seam(uv().y, pixel.y, 1, 0.07);
	return mullions.max(transom).max(slab);
}
