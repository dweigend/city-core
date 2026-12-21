/** Shared facade palettes and derivative-filtered cladding in local surface coordinates. */

import {
	float,
	floor,
	fract,
	fwidth,
	hash,
	mix,
	mx_noise_float,
	positionLocal,
	smoothstep
} from 'three/tsl';
import type { Node } from 'three/webgpu';

type Scalar = Node<'float'>;

/** Named surface colors as sRGB hex integers. */
export interface SurfacePalette {
	readonly wall: number;
	readonly plinth: number;
	readonly trim: number;
	readonly roof: number;
	readonly metal: number;
	readonly accent: number;
	readonly pipe: number;
	readonly infill: number;
	readonly glass: number;
	readonly frame: number;
}

/** Calibrated industrial palettes with dark infill keyed to each frame color. */
export const INDUSTRIAL_PALETTES = {
	ruhr: {
		wall: 0x9e5138,
		plinth: 0x5c3c30,
		trim: 0xcab699,
		roof: 0x857d72,
		metal: 0x2e3439,
		accent: 0xc27a30,
		pipe: 0x8a928a,
		infill: 0x2a2421,
		glass: 0x4f6773,
		frame: 0x23282c
	},
	concrete: {
		wall: 0xb7b1a4,
		plinth: 0x847e72,
		trim: 0xd9d3c6,
		roof: 0x9a9488,
		metal: 0x363c42,
		accent: 0xd6a53d,
		pipe: 0xc97b2e,
		infill: 0x353330,
		glass: 0x4b6370,
		frame: 0x282e33
	},
	bauhaus: {
		wall: 0xe6dfd0,
		plinth: 0x4d4b47,
		trim: 0xf2ede2,
		roof: 0xa6a096,
		metal: 0x23292e,
		accent: 0x35648c,
		pipe: 0xb8402e,
		infill: 0x252728,
		glass: 0x5c7988,
		frame: 0x1e2327
	},
	oxide: {
		wall: 0xbaaa8c,
		plinth: 0x6c6254,
		trim: 0xdfd5be,
		roof: 0x8c8578,
		metal: 0x763425,
		accent: 0xc49539,
		pipe: 0x4b6d60,
		infill: 0x362a23,
		glass: 0x526b70,
		frame: 0x4e251b
	},
	graphite: {
		wall: 0x4b5359,
		plinth: 0x31363a,
		trim: 0x8d9599,
		roof: 0x62686b,
		metal: 0x252b30,
		accent: 0xde9a3c,
		pipe: 0xd48334,
		infill: 0x24292c,
		glass: 0x567482,
		frame: 0x1d2226
	},
	maquette: {
		wall: 0xcfb092,
		plinth: 0x755f50,
		trim: 0xe7dac5,
		roof: 0x9d9487,
		metal: 0x455159,
		accent: 0xbf543e,
		pipe: 0x56777d,
		infill: 0x37302a,
		glass: 0x678a91,
		frame: 0x333c42
	}
} as const satisfies Readonly<Record<string, SurfacePalette>>;

/** Positive integer offset for the detail seed, including placement tone offsets. */
export function hashSalt(seed: Scalar): Scalar {
	return seed.mul(1013).add(100_000);
}

/** Antialiased mask of a joint of the given width at each multiple of pitch. */
export function seam(coord: Scalar, rate: Scalar, pitch: number, width: number): Scalar {
	const distance = fract(coord.div(pitch).add(0.5)).sub(0.5).abs().mul(pitch);
	const halfWidth = float(width * 0.5);
	const line = smoothstep(
		halfWidth.sub(rate),
		halfWidth.add(rate).max(0.0001),
		distance
	).oneMinus();
	return mix(line, width / pitch, smoothstep(pitch * 0.2, pitch * 0.45, rate));
}

/** Ground darkening over the lowest 1.5 m of the local mesh. */
export function groundShade(): Scalar {
	return mix(0.85, 1, smoothstep(0, 1.5, positionLocal.y));
}

/**
 * Selects brick, concrete, plaster, corrugated or steel-panel shading by cladding index.
 * Call in uniform fragment flow so metric UV derivatives are valid across role boundaries.
 */
export function claddingFactor(u: Scalar, v: Scalar, claddingIndex: Scalar, seed: Scalar): Scalar {
	const rateU = fwidth(u).toVar();
	const rateV = fwidth(v).toVar();
	const salt = hashSalt(seed);
	const stain = mx_noise_float(positionLocal.mul(0.32)).mul(0.06);
	const brick = brickPattern(u, v, rateU, rateV, salt);
	const concrete = panelPattern(u, v, rateU, rateV, salt, CONCRETE).add(stain);
	const plaster = stain.mul(0.7).add(0.98);
	const flutes = u.mul((Math.PI * 2) / 0.34).cos();
	const fluteFade = smoothstep(0.06, 0.16, rateU).oneMinus();
	const corrugated = flutes
		.mul(fluteFade)
		.mul(0.13)
		.add(0.98)
		.mul(seam(v, rateV, 5.5, 0.05).mul(-0.22).add(1));
	const panels = panelPattern(u, v, rateU, rateV, salt, STEEL_PANEL);
	const sheet = claddingIndex.lessThan(3.5).select(corrugated, panels);
	const smooth = claddingIndex.lessThan(2.5).select(plaster, sheet);
	return claddingIndex
		.lessThan(0.5)
		.select(brick, claddingIndex.lessThan(1.5).select(concrete, smooth));
}

const CONCRETE = { width: 2.4, height: 1.2, joint: 0.028, contrast: 0.16, variation: 0.08 };
const STEEL_PANEL = { width: 3.6, height: 1.1, joint: 0.04, contrast: 0.2, variation: 0.06 };

function brickPattern(u: Scalar, v: Scalar, rateU: Scalar, rateV: Scalar, salt: Scalar): Scalar {
	const row = floor(v.div(0.28));
	const shifted = u.add(fract(row.mul(0.5)).mul(0.84));
	const brick = row
		.mul(977)
		.add(floor(shifted.div(0.84)))
		.add(salt);
	const joint = seam(v, rateV, 0.28, 0.035).max(seam(shifted, rateU, 0.84, 0.035));
	return mix(hash(brick).mul(0.2).add(0.86), 0.72, joint);
}

function panelPattern(
	u: Scalar,
	v: Scalar,
	rateU: Scalar,
	rateV: Scalar,
	salt: Scalar,
	pattern: typeof CONCRETE
): Scalar {
	const { width, height, joint, contrast, variation } = pattern;
	const panel = floor(u.div(width))
		.mul(53)
		.add(floor(v.div(height)))
		.add(salt);
	const joints = seam(u, rateU, width, joint).max(seam(v, rateV, height, 0.028));
	return hash(panel)
		.mul(variation)
		.add(1 - variation)
		.sub(joints.mul(contrast));
}
