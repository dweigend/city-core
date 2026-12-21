/** Industrial glazing and door patterns from size-normalized metric pane UVs. */

import {
	cameraPosition,
	cameraViewMatrix,
	color,
	cross,
	Fn,
	fract,
	fwidth,
	hash,
	mix,
	normalFlat,
	normalWorldGeometry,
	positionWorld,
	smoothstep,
	uv,
	vec2,
	vec3
} from 'three/tsl';
import { DoubleSide, MeshStandardNodeMaterial, type Node } from 'three/webgpu';
import {
	INDUSTRIAL_PANE_CODES as PANE_CODES,
	INDUSTRIAL_PANE as Pane
} from '../../sim/grammars/industrial/industrial-surfaces.ts';
import { hashSalt, seam } from './facade-surface.ts';

type Scalar = Node<'float'>;
type Tone = Node<'vec3'>;

/** Albedo, reflection and physical channels of one glazed opening. */
interface GlassLook {
	readonly color: Tone;
	readonly emission: Tone;
	readonly roughness: Scalar;
	readonly metalness: Scalar;
}

const PANE_OPACITY = 0.28;
const SKY_HORIZON = color(0xb0cadb).rgb;
const SKY_ZENITH = color(0x7ca6bf).rgb;
const COOL_ROOM = color(0x2d4252).rgb;
const WARM_ROOM = color(0xe4b472).rgb;

/** Metric half-width of every glazing bar in meters. */
const BAR = 0.022;

/**
 * Opaque glass with a recessed room and an emissive sky reflection under reveal shadows. The
 * reflection follows the smooth normal. The room needs `facet`, the flat normal of the pane from
 * `facetNormal()`, or its walls would bend.
 */
export function parallaxGlass(
	meta: Node<'vec4'>,
	seed: Scalar,
	tint: Tone,
	frame: Tone,
	pixel: Node<'vec2'>,
	facet: Tone
): GlassLook {
	const { view, fresnel, sky } = glassView();
	const code = paneCode(meta);
	const mask = frameMask(meta, pixel, code.shape).toVar();
	const room = interiorRoom(meta, facet, view, code.room.add(hashSalt(seed)));
	const reflection = mix(tint, sky, 0.55);
	return {
		color: mix(mix(room, reflection, fresnel.mul(0.75).add(0.12)), frame, mask),
		emission: sky.mul(fresnel.mul(0.36)).add(room.mul(0.24)).mul(mask.oneMinus()),
		roughness: mix(0.12, 0.67, mask),
		metalness: mix(0.27, 0.5, mask)
	};
}

/** Flat world normal of the triangle. Takes derivatives, so callers hoist it above any branch. */
export function facetNormal(): Tone {
	return normalFlat.transformNormalByInverseViewMatrix(cameraViewMatrix);
}

/** Lamp or daylight tone of one room from its hash in [0, 1). */
export function roomColor(room: Scalar): Tone {
	return mix(COOL_ROOM, WARM_ROOM, room.mul(0.62).add(0.13));
}

/** Real clear glass for individual envelopes, with solid steel mullions and live palette colors. */
export function clearGlass(meta: Node<'vec4'>, tint: Tone, frame: Tone): MeshStandardNodeMaterial {
	const material = new MeshStandardNodeMaterial({
		side: DoubleSide,
		transparent: true,
		depthWrite: false
	});
	const mask = Fn(() => frameMask(meta, fwidth(uv()), paneCode(meta).shape))().toVar();
	const { fresnel, sky } = glassView();
	material.colorNode = mix(mix(tint.mul(0.85), sky, fresnel.mul(0.75).add(0.15)), frame, mask);
	material.emissiveNode = sky.mul(fresnel.mul(0.42)).mul(mask.oneMinus());
	material.opacityNode = mix(mix(PANE_OPACITY, 0.78, fresnel), 1, mask);
	material.roughnessNode = mix(0.08, 0.66, mask);
	material.metalnessNode = mix(0.18, 0.5, mask);
	return material;
}

/** Sheet-metal tone of door leaves, light enough to read in the shadow of a canopy. */
export function doorTone(metal: Tone, trim: Tone): Tone {
	return mix(metal, trim, 0.22);
}

/**
 * Shade of overlapping slats: each catches light on its upper edge and falls off toward the next.
 * Slats narrower than a pixel average out. `rate` is the screen derivative of `coord`.
 */
export function slatShade(coord: Scalar, rate: Scalar, pitch: number, contrast: number): Scalar {
	const resolved = smoothstep(0.2, 0.6, rate.div(pitch)).oneMinus();
	return fract(coord.div(pitch)).sub(0.5).mul(resolved).mul(contrast).add(1);
}

/** Roller door with a solid perimeter frame; `pixel` is the pane UV derivative. */
export function slattedDoor(
	meta: Node<'vec4'>,
	leaf: Tone,
	frame: Tone,
	uvPixel: Node<'vec2'>
): Tone {
	const size = meta.yz.max(0.01);
	const metric = uv().mul(size);
	const pixel = uvPixel.mul(size).toVar();
	const rim = metric.min(size.sub(metric));
	const edge = smoothstep(0.07, pixel.x.max(pixel.y).add(0.09), rim.x.min(rim.y)).oneMinus();
	const gaps = seam(metric.y, pixel.y, 0.14, 0.018).mul(-0.45).add(1.06);
	return mix(leaf.mul(slatShade(metric.y, pixel.y, 0.14, 0.5)).mul(gaps), frame, edge);
}

/**
 * Pane mullions and rim from metric pane coordinates. `pixel` is the screen derivative of the
 * pane UV; callers may hoist it so this function itself never takes a derivative.
 */
function frameMask(meta: Node<'vec4'>, pixel: Node<'vec2'>, shape: Scalar): Scalar {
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
	const roundBars = spokes(round, smear, 1).max(ring(round, radius.mul(0.5), smear));
	const arch = metric.sub(vec2(radius, size.y.sub(radius)));
	const archTop = arch.y.greaterThan(0);
	const fan = spokes(arch, smear, 0).max(ring(arch, radius.mul(0.5), smear));
	const arched = archTop.select(fan, bars).max(bar(arch.y.abs(), smear));
	const curvedEdge = archTop.select(radius.sub(arch.length()), rectEdge);
	const isRound = shape.equal(Pane.round);
	const isArch = shape.equal(Pane.arch);
	const edge = isRound.select(radius.sub(round.length()), isArch.select(curvedEdge, rectEdge));
	const muntins = isRound.select(roundBars, isArch.select(arched, bars));
	const rimMask = smoothstep(0.06, smear.add(0.075), edge).oneMinus();
	return muntins.max(rimMask);
}

/** Rounds the interpolated pane channel, then splits its outline code from the baked room key. */
function paneCode(meta: Node<'vec4'>): { readonly shape: Scalar; readonly room: Scalar } {
	const packed = meta.w.round().toVar();
	const room = packed.div(PANE_CODES).floor().toVar();
	return { shape: packed.sub(room.mul(PANE_CODES)), room };
}

/** Anti-aliased bar of metric half-width `BAR` at metric distance `distance` from its axis. */
function bar(distance: Scalar, smear: Scalar): Scalar {
	return smoothstep(smear.negate().add(BAR), smear.add(BAR), distance).oneMinus();
}

/** Constant-width spokes through `centered` at 45° steps; `level` keeps or drops the horizontal. */
function spokes(centered: Node<'vec2'>, smear: Scalar, level: number): Scalar {
	const diagonal = centered.x.sub(centered.y).abs().min(centered.x.add(centered.y).abs());
	const upright = centered.x.abs().min(diagonal.mul(Math.SQRT1_2));
	const distance = level ? upright.min(centered.y.abs()) : upright;
	return bar(distance, smear);
}

/** Constant-width concentric ring of metric radius `radius`. */
function ring(centered: Node<'vec2'>, radius: Scalar, smear: Scalar): Scalar {
	return bar(centered.length().sub(radius).abs(), smear);
}

function glassView() {
	const normal = normalWorldGeometry;
	const view = cameraPosition.sub(positionWorld).normalize();
	const fresnel = normal.dot(view).abs().clamp().oneMinus().pow(2.4);
	const sky = mix(SKY_HORIZON, SKY_ZENITH, uv().y.mul(0.55).add(normal.y.mul(0.35)).clamp());
	return { view, fresnel, sky };
}

function interiorRoom(meta: Node<'vec4'>, normal: Tone, view: Tone, roomKey: Scalar): Tone {
	const horizontal = cross(vec3(0, 1, 0), normal);
	const tangent = normal.y
		.abs()
		.greaterThan(0.999)
		.select(vec3(1, 0, 0), horizontal)
		.normalize();
	const up = cross(normal, tangent).normalize();
	const facing = normal.dot(view).max(0.18);
	const ray = vec2(view.dot(tangent), view.dot(up)).negate().div(facing);
	const roomSize = meta.yz.max(0.8);
	const origin = uv().mul(roomSize);
	const far = mix(origin, roomSize.sub(origin), smoothstep(-0.001, 0.001, ray));
	const travel = far.div(ray.abs().max(0.001));
	const backWall = smoothstep(3.2, 3.6, travel.x.min(travel.y));
	const sideWall = smoothstep(-0.08, 0.08, travel.y.sub(travel.x));
	const floorLight = mix(0.85, 0.38, smoothstep(-0.01, 0.01, ray.y));
	const roomTone = roomColor(hash(roomKey));
	return roomTone.mul(mix(floorLight, 0.96, sideWall)).mul(mix(1, 0.62, backWall));
}
