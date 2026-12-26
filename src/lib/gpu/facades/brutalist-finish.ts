/** Generates the retained, derivative-filtered Brutalist finish array. */

import {
	DataArrayTexture,
	LinearFilter,
	LinearMipmapLinearFilter,
	RepeatWrapping
} from 'three/webgpu';
import { rng } from '../../sim/seeded-random.ts';

const SIZE = 256;

/** Layer order for the live finish uniform (A8). */
export const BRUTALIST_FINISHES = ['smooth', 'board', 'hammered'] as const;

/** Horizontal repeat of flat panels, in meters. */
export const PANEL_SPAN = 0.9;
/** Eight hammered flutes or eight board courses, in meters. */
export const FORM_SPAN = 0.96;

/**
 * Creates three 256² swatches. R encodes centered albedo, G encodes centered lateral slope.
 * Owns no GPU resources beyond the returned texture, which the shading must dispose.
 */
export function createBrutalistFinish(): DataArrayTexture {
	const data = new Uint8Array(SIZE * SIZE * 4 * BRUTALIST_FINISHES.length);
	for (const [layer, swatch] of [smooth, boards, hammered].entries())
		fillLayer(data, layer, swatch);
	const map = new DataArrayTexture(data, SIZE, SIZE, BRUTALIST_FINISHES.length);
	map.wrapS = map.wrapT = RepeatWrapping;
	map.magFilter = LinearFilter;
	map.minFilter = LinearMipmapLinearFilter;
	map.generateMipmaps = true;
	map.needsUpdate = true;
	return map;
}

type Swatch = (u: number, v: number) => number;

function fillLayer(data: Uint8Array, layer: number, swatch: Swatch): void {
	const field = new Float32Array(SIZE * SIZE);
	const noise = rng(629);
	let sum = 0;
	for (let i = 0; i < field.length; i++) {
		const u = ((i % SIZE) + 0.5) / SIZE;
		const v = (Math.floor(i / SIZE) + 0.5) / SIZE;
		field[i] = swatch(u, v) + (noise() - 0.5) * 0.19;
		sum += field[i];
	}
	const mean = sum / field.length;
	for (let i = 0; i < field.length; i++) {
		const u = ((i % SIZE) + 0.5) / SIZE;
		const at = (layer * field.length + i) * 4;
		data[at] = encode(field[i] - mean);
		data[at + 1] = layer === 2 ? encode(((8 * u) % 1) * 2 - 1) : 128;
		data[at + 3] = 255;
	}
}

function encode(signal: number): number {
	return 128 + Math.round(127 * Math.max(-1, Math.min(1, signal)));
}

function smooth(u: number, v: number): number {
	const seam = Math.min(u, 1 - u, Math.abs(v * 2 - Math.round(v * 2)) * 1.8);
	const tie = Math.hypot((u - 0.5) * PANEL_SPAN, (Math.abs(((v * 2) % 1) - 0.5) - 0.28) * 1.7);
	return -Math.max(mark(seam * PANEL_SPAN, 0.008) * 0.72, mark(tie, 0.018) * 0.88);
}

function boards(u: number, v: number): number {
	const course = v * 8;
	const seam = Math.abs(course - Math.round(course)) * 0.12;
	const grain = Math.sin(u * Math.PI * 4 + Math.floor(course) * 2.4) * 0.13;
	return ((Math.floor(course) % 3) - 1) * 0.2 + grain - mark(seam, 0.004) * 0.59;
}

function hammered(u: number): number {
	return (Math.abs(((u * 8) % 1) - 0.5) * 2 - 0.5) * 0.95;
}

function mark(distance: number, width: number): number {
	return Math.max(0, 1 - distance / width);
}
