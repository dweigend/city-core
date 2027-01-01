/** Industrial glazing and door patterns from size-normalized metric pane UVs. */

import * as tsl from 'three/tsl';
import { DoubleSide, MeshStandardNodeMaterial, type Node } from 'three/webgpu';
import { MaterialRole } from '../../sim/grammars/index.ts';
import { PANE_CODES, Pane, Tone } from '../../sim/grammars/industrial/industrial-mesh.ts';
import { meta } from './facade-shading.ts';
import { hashSalt, seam } from './facade-surface.ts';
import type { PaletteLookup } from './industrial-palettes.ts';
import type { RoleFinishes } from './role-finishes.ts';

const { color, cross, float, Fn, fract, hash, mix, smoothstep, uv, vec2, vec3 } = tsl;
type Scalar = Node<'float'>;
type Vec2 = Node<'vec2'>;
type Vec3 = Node<'vec3'>;

/** Live colors of one pane or door, and the screen derivative `pixel` of its UVs. */
interface PaneLook {
	readonly lookup: PaletteLookup;
	readonly finishes: RoleFinishes;
	readonly pixel: Vec2;
}

const SKY_HORIZON = color(0xb0cadb).rgb;
const SKY_ZENITH = color(0x7ca6bf).rgb;
const COOL_ROOM = color(0x2d4252).rgb;
const WARM_ROOM = color(0xe4b472).rgb;
/** Metric half-width of every glazing bar in meters. */
const BAR = 0.022;

/** Opaque glass over a recessed room, whose walls need the flat normal `facet` to stay straight. */
export function parallaxGlass({ lookup, finishes, pixel }: PaneLook, seed: Scalar, facet: Vec3) {
	const { view, fresnel, sky } = glassView();
	const code = paneCode();
	const mask = frameMask(pixel, code.shape).toVar();
	const room = interiorRoom(facet, view, code.room.add(hashSalt(seed)));
	const reflection = mix(lookup('glass'), sky, 0.55);
	const pane = finishes.over(MaterialRole.glass, {
		color: mix(room, reflection, fresnel.mul(0.75).add(0.12)),
		roughness: float(0.12),
		metalness: float(0.27)
	});
	return {
		color: mix(pane.color, lookup('frame'), mask),
		emission: sky.mul(fresnel.mul(0.36)).add(room.mul(0.24)).mul(mask.oneMinus()),
		roughness: mix(pane.roughness, 0.67, mask),
		metalness: mix(pane.metalness, 0.5, mask)
	};
}

/** Flat world normal of the triangle. Takes derivatives, so callers hoist it above any branch. */
export function facetNormal(): Vec3 {
	return tsl.normalFlat.transformNormalByInverseViewMatrix(tsl.cameraViewMatrix);
}

/** Lamp or daylight tone of one room from its hash in [0, 1). */
export function roomColor(room: Scalar): Vec3 {
	return mix(COOL_ROOM, WARM_ROOM, room.mul(0.62).add(0.13));
}

/** Real clear glass for individual envelopes, with solid steel mullions and live palette colors. */
export function clearGlass(
	lookup: PaletteLookup,
	finishes: RoleFinishes
): MeshStandardNodeMaterial {
	const flags = { side: DoubleSide, transparent: true, depthWrite: false } as const;
	const material = new MeshStandardNodeMaterial(flags);
	const mask = Fn(() => frameMask(tsl.fwidth(uv()), paneCode().shape))().toVar();
	const { fresnel, sky } = glassView();
	const pane = finishes.over(MaterialRole.glass, {
		color: mix(lookup('glass').mul(0.85), sky, fresnel.mul(0.75).add(0.15)),
		roughness: float(0.08),
		metalness: float(0.18)
	});
	material.colorNode = mix(pane.color, lookup('frame'), mask);
	material.emissiveNode = sky.mul(fresnel.mul(0.42)).mul(mask.oneMinus());
	material.opacityNode = mix(mix(0.28, 0.78, fresnel), 1, mask);
	material.roughnessNode = mix(pane.roughness, 0.66, mask);
	material.metalnessNode = mix(pane.metalness, 0.5, mask);
	return material;
}

/** Sheet-metal tone of door leaves, light enough to read in the shadow of a canopy. */
export function doorTone(lookup: PaletteLookup, finishes: RoleFinishes): Vec3 {
	return finishes.tint(MaterialRole.door, mix(lookup(Tone.metal), lookup(Tone.trim), 0.22));
}

/** Slats lit on their upper edge; `rate` is the derivative of `coord` and averages narrow ones. */
export function slatShade(coord: Scalar, rate: Scalar, pitch: number, contrast: number): Scalar {
	const resolved = smoothstep(0.2, 0.6, rate.div(pitch)).oneMinus();
	return fract(coord.div(pitch)).sub(0.5).mul(resolved).mul(contrast).add(1);
}

/** Roller door with a solid perimeter frame. */
export function slattedDoor({ lookup, finishes, pixel: uvPixel }: PaneLook): Vec3 {
	const size = meta.yz.max(0.01);
	const metric = uv().mul(size);
	const pixel = uvPixel.mul(size).toVar();
	const rim = metric.min(size.sub(metric));
	const edge = smoothstep(0.07, pixel.x.max(pixel.y).add(0.09), rim.x.min(rim.y)).oneMinus();
	const gaps = seam(metric.y, pixel.y, 0.14, 0.018).mul(-0.45).add(1.06);
	const slats = doorTone(lookup, finishes).mul(slatShade(metric.y, pixel.y, 0.14, 0.5));
	return mix(slats.mul(gaps), lookup('frame'), edge);
}

/** Pane mullions and rim. Takes the UV derivative `pixel`, so it may run inside a branch. */
function frameMask(pixel: Vec2, shape: Scalar): Scalar {
	const size = meta.yz.max(0.01);
	const metric = uv().mul(size);
	const blur = pixel.mul(size).toVar();
	const smear = blur.x.max(blur.y);
	const radius = size.x.mul(0.5);
	const cells = size.div(vec2(0.68, 0.62)).round().max(1);
	const grid = uv().mul(cells);
	const gridPixel = pixel.mul(cells);
	const bars = seam(grid.x, gridPixel.x, 1, 0.065).max(seam(grid.y, gridPixel.y, 1, 0.065));
	const rim = metric.min(size.sub(metric));
	const rectEdge = rim.x.min(rim.y);
	const round = metric.sub(size.mul(0.5));
	const roundBars = wheel(round, radius, smear, 1);
	const arch = metric.sub(vec2(radius, size.y.sub(radius)));
	const archTop = arch.y.greaterThan(0);
	const fan = wheel(arch, radius, smear, 0);
	const arched = archTop.select(fan, bars).max(bar(arch.y.abs(), smear));
	const curvedEdge = archTop.select(radius.sub(arch.length()), rectEdge);
	const isRound = shape.equal(Pane.round);
	const isArch = shape.equal(Pane.arch);
	const edge = isRound.select(radius.sub(round.length()), isArch.select(curvedEdge, rectEdge));
	const muntins = isRound.select(roundBars, isArch.select(arched, bars));
	return muntins.max(smoothstep(0.06, smear.add(0.075), edge).oneMinus());
}

/** Rounds the interpolated pane channel, then splits its outline code from the baked room key. */
function paneCode() {
	const packed = meta.w.round().toVar();
	const room = packed.div(PANE_CODES).floor().toVar();
	return { shape: packed.sub(room.mul(PANE_CODES)), room };
}

/** Anti-aliased bar of metric half-width `BAR` at metric distance `distance` from its axis. */
function bar(distance: Scalar, smear: Scalar): Scalar {
	return smoothstep(smear.negate().add(BAR), smear.add(BAR), distance).oneMinus();
}

/** Spokes at 45° steps with a ring at half the radius; `level` keeps or drops the horizontal. */
function wheel(centered: Vec2, radius: Scalar, smear: Scalar, level: number): Scalar {
	const diagonal = centered.x.sub(centered.y).abs().min(centered.x.add(centered.y).abs());
	const upright = centered.x.abs().min(diagonal.mul(Math.SQRT1_2));
	const spokes = bar(level ? upright.min(centered.y.abs()) : upright, smear);
	return spokes.max(bar(centered.length().sub(radius.mul(0.5)).abs(), smear));
}

function glassView() {
	const normal = tsl.normalWorldGeometry;
	const view = tsl.cameraPosition.sub(tsl.positionWorld).normalize();
	const fresnel = normal.dot(view).abs().clamp().oneMinus().pow(2.4);
	const sky = mix(SKY_HORIZON, SKY_ZENITH, uv().y.mul(0.55).add(normal.y.mul(0.35)).clamp());
	return { view, fresnel, sky };
}

function interiorRoom(normal: Vec3, view: Vec3, roomKey: Scalar): Vec3 {
	const horizontal = cross(vec3(0, 1, 0), normal);
	const isFlat = normal.y.abs().greaterThan(0.999);
	const tangent = isFlat.select(vec3(1, 0, 0), horizontal).normalize();
	const up = cross(normal, tangent).normalize();
	const slope = vec2(view.dot(tangent), view.dot(up)).negate();
	const ray = slope.div(normal.dot(view).max(0.18));
	const roomSize = meta.yz.max(0.8);
	const origin = uv().mul(roomSize);
	const far = mix(origin, roomSize.sub(origin), smoothstep(-0.001, 0.001, ray));
	const travel = far.div(ray.abs().max(0.001));
	const backWall = smoothstep(3.2, 3.6, travel.x.min(travel.y));
	const sideWall = smoothstep(-0.08, 0.08, travel.y.sub(travel.x));
	const floorLight = mix(0.85, 0.38, smoothstep(-0.01, 0.01, ray.y));
	const light = mix(floorLight, 0.96, sideWall);
	return roomColor(hash(roomKey))
		.mul(light)
		.mul(mix(1, 0.62, backWall));
}
