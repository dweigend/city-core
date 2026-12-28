/** Perforates a wall with wave fields: Chladni plates, moiré beats and plaited cords. */

import { Vector2 } from 'three/src/math/Vector2.js';
import { rng } from '../../../seeded-random.ts';
import { cellCentroid } from '../../facade/convex-cell.ts';
import { fieldHoles, shareLevel } from './field-holes.ts';
import { type ModuleSize, repeatModules } from './module-lattice.ts';
import { type RecentValues, recall } from './pattern-cache.ts';
import type { ModularPattern } from './pattern-types.ts';

/** Scalar field over one module in module units; apertures lie where it is high. */
type WaveField = (u: number, v: number) => number;

/** Samples along one module, and beyond each border for apertures that cross it. */
const SAMPLES = 64;
const OVERLAP = 16;
/** Moves the samples off the symmetry axes, or mirrored corners would line up in one row. */
const SAMPLE_SHIFT = 0.21;
/** Moves the module borders off the symmetry lines, on which a center would count twice or never. */
const HOME_SHIFT = 0.0371;
const TURN = 2 * Math.PI;
/** Edge of a Chladni plate in bays and storeys, and its two wave numbers per variant. */
const PLATE = 2;
const CHLADNI_MODES = [
	[4, 2],
	[5, 1],
	[5, 3]
] as const;
/** Moiré period in bays and storeys, with the waves of both gratings across and up. */
const BEAT = 4;
const GRATINGS = [
	[3, 0],
	[4, 3]
] as const;
const BEND = 0.055;
/** Two mirrored cords of three strands in bays, and the storeys of one full turn. */
const CORDS = 2.7;
const PLAIT = 4;
/** Lowest levels at which apertures stay apart: a wave product and half a strand in meters. */
const MIN_PRODUCT = 0.05;
const MIN_STRAND = 0.14;

/** Traced modules by pattern, solid share and what else shapes them; all LODs share one entry. */
const solvedModules: RecentValues<Vector2[][]> = new Map();

/** Vibrating plates whose nodal lines, where the sand gathers, remain as ribs. */
export const chladni: ModularPattern = (chart, design, merge) => {
	const scale = PLATE * merge;
	const size = { width: design.bay * scale, height: chart.floor * design.order * scale };
	const variants = CHLADNI_MODES.map(([n, m]) =>
		recall(solvedModules, `chladni/${n}/${m}/${design.solid}`, () => {
			const wave = (a: number, b: number) => Math.cos(a * Math.PI) * Math.cos(b * Math.PI);
			const plate: WaveField = (u, v) => Math.abs(wave(n * u, m * v) - wave(m * u, n * v));
			return waveHoles(plate, design.solid, MIN_PRODUCT, 0);
		})
	);
	return repeatModules(chart, size, () => ([column, row]) => {
		const draw = rng(chart.seed, `chladni/${column}/${row}`)();
		return variants[Math.floor(draw * variants.length)];
	});
};

/** Beats of two bar screens, one upright and one tilted and bent. */
export const moire: ModularPattern = (chart, design, merge) => {
	const scale = BEAT * merge;
	const size = { width: design.bay * scale, height: chart.floor * design.order * scale };
	const [upright, tilted] = GRATINGS;
	const start = rng(chart.seed, 'moire')();
	const beats: WaveField = (u, v) => {
		const lens = BEND * Math.sin(TURN * (v + start));
		const first = Math.cos(TURN * (upright[0] * u + upright[1] * v + lens));
		return first * Math.cos(TURN * (tilted[0] * u + tilted[1] * v - 2 * lens + start));
	};
	const holes = recall(solvedModules, `moire/${start}/${design.solid}`, () =>
		waveHoles(beats, design.solid, MIN_PRODUCT, OVERLAP)
	);
	return repeatModules(chart, size, () => () => holes);
};

/** Upright plaits of three sine strands; mirrored neighbors touch and close the gaps between them. */
export const braid: ModularPattern = (chart, design, merge) => {
	const width = design.bay * CORDS * merge;
	const size = { width, height: chart.floor * design.order * PLAIT * merge };
	return repeatModules(chart, size, (module) => {
		const key = `braid/${module.width}/${module.height}/${design.solid}`;
		const holes = recall(solvedModules, key, () =>
			waveHoles(strandDistance(module), design.solid, MIN_STRAND, OVERLAP)
		);
		return () => holes;
	});
};

/** Distance in meters to the nearest strand axis of two mirrored cords. */
function strandDistance({ width, height }: ModuleSize): WaveField {
	const reach = width / 4;
	return (u, v) => {
		const cord = Math.floor(u * 2);
		const across = (u * 2 - cord - 0.5) * 2 * reach * (cord % 2 === 0 ? 1 : -1);
		const gaps = [0, 1, 2].map((strand) => {
			const angle = TURN * (v + strand / 3);
			const slope = (reach * TURN * Math.cos(angle)) / height;
			return Math.abs(across - reach * Math.sin(angle)) / Math.hypot(1, slope);
		});
		return Math.min(...gaps);
	};
}

/**
 * Apertures of one module in module units where a field exceeds the level of the solid share. With an
 * `overlap` the field repeats, and each aperture belongs to the module that holds its center.
 */
function waveHoles(field: WaveField, solid: number, minimum: number, overlap: number): Vector2[][] {
	const side = SAMPLES + 2 * overlap;
	const origin = overlap + SAMPLE_SHIFT;
	const at = (index: number) => (index + 0.5 - origin) / SAMPLES;
	const values = Float64Array.from({ length: side ** 2 }, (_, i) =>
		field(at(i % side), at(Math.floor(i / side)))
	);
	const level = Math.max(minimum, shareLevel(values, solid));
	const raster = { columns: side, rows: side, values: values.map((value) => value - level) };
	const rings = fieldHoles(raster).map((ring) =>
		ring.map(({ x, y }) => new Vector2(x - origin, y - origin).divideScalar(SAMPLES))
	);
	if (overlap === 0) return rings;
	return rings.filter((ring) => {
		const { x, y } = cellCentroid(ring);
		return Math.floor(x + HOME_SHIFT) === 0 && Math.floor(y + HOME_SHIFT) === 0;
	});
}
