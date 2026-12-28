/** Generates the retained, derivative-filtered Brutalist finish array. */

import {
	DataArrayTexture,
	LinearFilter,
	LinearMipmapLinearFilter,
	RepeatWrapping
} from 'three/webgpu';
import {
	BRUTALIST_FINISHES,
	type BrutalistFinish
} from '../../sim/grammars/brutalist/brutalist-params.ts';
import { rng } from '../../sim/seeded-random.ts';
import * as swatches from './brutalist-swatches.ts';

const SIZE = 256;
const { FORM_SPAN } = swatches;
/** Horizontal repeat of rain streaks, in meters. */
const STREAK_SPAN = 3.84;

/** One texture layer and how it covers a wall. */
interface FinishLayer {
	readonly albedo: swatches.Swatch;
	/** Lateral relief slope; flat when omitted. */
	readonly slope?: swatches.Swatch;
	/** Upward relief slope; flat when omitted. */
	readonly rise?: swatches.Swatch;
	/** Horizontal repeat in meters. */
	readonly width: number;
	/** Vertical repeat in meters; one storey when omitted. */
	readonly height?: number;
	/** Relative albedo change at full signal. */
	readonly contrast: number;
}

const LAYERS = {
	smooth: { albedo: swatches.smooth, width: swatches.PANEL_SPAN, contrast: 0.08 },
	board: {
		albedo: swatches.boards,
		rise: swatches.boardRise,
		width: swatches.BOARD_SPAN,
		height: FORM_SPAN,
		contrast: 0.32
	},
	hammered: {
		albedo: swatches.hammered,
		slope: swatches.fluteSlope,
		width: FORM_SPAN,
		contrast: 0.08
	},
	weave: {
		albedo: swatches.weave,
		slope: swatches.weaveSlope,
		width: FORM_SPAN,
		height: FORM_SPAN,
		contrast: 0.2
	},
	aggregate: {
		albedo: swatches.aggregate,
		slope: swatches.aggregateSlope,
		width: FORM_SPAN,
		height: FORM_SPAN,
		contrast: 0.42
	},
	weathering: { albedo: swatches.weathering, width: STREAK_SPAN, contrast: 0.46 }
} as const satisfies Record<BrutalistFinish, FinishLayer>;

/** Layer order for the live finish uniform (A8), as authored in the parameters. */
export { BRUTALIST_FINISHES };

/** Uniform values of one finish: repeats per meter across and up (0 = per storey), contrast. */
export function finishScale(finish: BrutalistFinish): readonly [number, number, number] {
	const { width, height, contrast }: FinishLayer = LAYERS[finish];
	return [1 / width, height ? 1 / height : 0, contrast];
}

let texels: Uint8Array | undefined;

/**
 * Creates one 256² swatch per finish. R encodes centered albedo, G and B the centered lateral
 * and upward slopes.
 * Textures share their CPU texels. The shading must dispose the returned texture.
 */
export function createBrutalistFinish(): DataArrayTexture {
	texels ??= paintLayers();
	const map = new DataArrayTexture(texels, SIZE, SIZE, BRUTALIST_FINISHES.length);
	map.wrapS = map.wrapT = RepeatWrapping;
	map.magFilter = LinearFilter;
	map.minFilter = LinearMipmapLinearFilter;
	map.generateMipmaps = true;
	map.needsUpdate = true;
	return map;
}

function paintLayers(): Uint8Array {
	const data = new Uint8Array(SIZE * SIZE * 4 * BRUTALIST_FINISHES.length);
	for (const [layer, finish] of BRUTALIST_FINISHES.entries())
		fillLayer(data, layer, LAYERS[finish]);
	return data;
}

function fillLayer(data: Uint8Array, layer: number, { albedo, slope, rise }: FinishLayer): void {
	const field = new Float32Array(SIZE * SIZE);
	const noise = rng(629);
	let sum = 0;
	for (let i = 0; i < field.length; i++) {
		field[i] = albedo(...texelCenter(i)) + (noise() - 0.5) * 0.19;
		sum += field[i];
	}
	const mean = sum / field.length;
	for (let i = 0; i < field.length; i++) {
		const at = (layer * field.length + i) * 4;
		data[at] = encode(field[i] - mean);
		data[at + 1] = encode(slope?.(...texelCenter(i)) ?? 0);
		data[at + 2] = encode(rise?.(...texelCenter(i)) ?? 0);
		data[at + 3] = 255;
	}
}

function texelCenter(i: number): [number, number] {
	return [((i % SIZE) + 0.5) / SIZE, (Math.floor(i / SIZE) + 0.5) / SIZE];
}

function encode(signal: number): number {
	return 128 + Math.round(127 * Math.max(-1, Math.min(1, signal)));
}
