/**
 * Marches rain, roof spill and irrigation down a wall row by row. Glass passes water on, sills
 * throw part of it off and streak the rest at their corners, and masonry absorbs it.
 */

import type { SiteClimate } from '../contracts/cohort.ts';
import { createSurfaceField, meanField, type SurfaceField } from '../contracts/surface-field.ts';
import type { DripLine, WallOpening, WallSurface } from '../contracts/surfaces.ts';
import { nominalLiters } from './cistern-balance.ts';
import { HYDROLOGY_CELL } from './exposure.ts';
import type { SurfaceExposure, SurfaceHydrology } from './hydrology-types.ts';
import { jointRetention, openingAt, openingsAtRow, sillAbove } from './masonry.ts';

/** Water inputs of one wall. */
export interface WallWaterInput {
	readonly wall: WallSurface;
	readonly exposure: SurfaceExposure;
	readonly climate: SiteClimate;
	/** Base substrate score in [0, 1]. */
	readonly retention: number;
	/** Roof spill per column in liters. */
	readonly spill: Float64Array;
	readonly dripLines: readonly DripLine[];
	/** Delivered share of the nominal drip rate. */
	readonly supply: number;
}

/** Water state and budget of one wall in liters. */
export interface WallWater {
	readonly hydrology: SurfaceHydrology;
	/** Rain that the wall itself caught. */
	readonly rainLiters: number;
	readonly absorbedLiters: number;
	readonly dischargedLiters: number;
}

/** Liters per square meter and balance period at one meter of annual rain. */
const RAIN_SCALE = 18;
/** Wall height in meters over which masonry absorbs most of the film. */
const ABSORPTION_LENGTH = 3.6;
/** Share of the water that drips off a sill. */
const SILL_THROW_OFF = 0.42;
/** Runoff in liters per meter that counts as a full water film. */
const FULL_FILM = 22;
const LATERAL_SPREAD = 0.14;
/** Dampness of the band below a sill, and the inflow in liters per meter that keeps it damp. */
const SHELTERED = { moisture: 0.08, runoff: 0.05, wetting: 0.5 } as const;

/** Solves the water balance of one wall. */
export function solveWall(input: WallWaterInput): WallWater {
	const march = new WallMarch(input);
	return march.run();
}

class WallMarch {
	private readonly moisture: SurfaceField;
	private readonly runoff: SurfaceField;
	private readonly retained: SurfaceField;
	private readonly irrigation: Float64Array;
	private readonly cellWidth: number;
	private readonly cellHeight: number;
	private readonly absorption: number;
	private flux: Float64Array;
	private next: Float64Array;
	/** Openings that the current row crosses or runs right below. */
	private rowOpenings: readonly WallOpening[] = [];
	private rainLiters = 0;
	private absorbedLiters = 0;
	private dischargedLiters = 0;

	constructor(private readonly input: WallWaterInput) {
		const { wall, dripLines, supply, spill } = input;
		const field = () => createSurfaceField(wall.key, wall.width, wall.height, HYDROLOGY_CELL);
		this.moisture = field();
		this.runoff = field();
		this.retained = field();
		this.cellWidth = wall.width / this.moisture.cols;
		this.cellHeight = wall.height / this.moisture.rows;
		this.absorption = 1 - Math.exp(-this.cellHeight / ABSORPTION_LENGTH);
		this.irrigation = spreadDrip(dripLines, this.moisture, supply);
		this.flux = Float64Array.from(spill);
		this.next = new Float64Array(this.flux.length);
	}

	run(): WallWater {
		const { cols, rows } = this.moisture;
		for (let row = rows - 1; row >= 0; row--) {
			this.next.fill(0);
			this.rowOpenings = openingsAtRow(
				this.input.wall,
				(row + 0.5) * this.cellHeight,
				this.cellHeight
			);
			for (let col = 0; col < cols; col++) this.stepCell(col, row);
			this.spreadLaterally();
		}
		for (const liters of this.flux) this.dischargedLiters += liters;
		const { moisture, runoff, retained: retention, input } = this;
		const { rainLiters, absorbedLiters, dischargedLiters } = this;
		const { sunlight } = input.exposure;
		const fields = { moisture, runoff, retention, sunlight, meanMoisture: meanField(moisture) };
		return {
			hydrology: { surfaceKey: input.wall.key, ...fields },
			rainLiters,
			absorbedLiters,
			dischargedLiters
		};
	}

	private stepCell(col: number, row: number): void {
		const { wall, exposure, climate } = this.input;
		const cell = row * this.moisture.cols + col;
		const u = (col + 0.5) * this.cellWidth;
		const v = (row + 0.5) * this.cellHeight;
		const depth = (climate.annualRainMm / 1000) * RAIN_SCALE * exposure.rain.data[cell];
		const rain = depth * this.cellWidth * this.cellHeight;
		const incoming = this.flux[col] + rain + this.irrigation[cell];
		this.rainLiters += rain;
		if (openingAt(this.rowOpenings, u, v)) {
			this.next[col] += incoming;
			this.runoff.data[cell] = this.filmOf(incoming);
			return;
		}
		const sill = sillAbove(this.rowOpenings, u, v, this.cellHeight);
		if (sill) this.passSill(sill, cell, incoming);
		else this.absorb(cell, col, incoming, jointRetention(wall, u, v, this.input.retention));
	}

	private passSill({ u0, u1 }: WallOpening, cell: number, incoming: number): void {
		const thrownOff = incoming * SILL_THROW_OFF;
		const corner = (incoming - thrownOff) / 2;
		this.next[this.columnAt(u0, -1)] += corner;
		this.next[this.columnAt(u1, 1)] += corner;
		this.dischargedLiters += thrownOff;
		const wetness = Math.min(1, incoming / (SHELTERED.wetting * this.cellWidth));
		this.moisture.data[cell] = SHELTERED.moisture * wetness;
		this.runoff.data[cell] = SHELTERED.runoff * wetness;
		this.retained.data[cell] = this.input.retention;
	}

	private absorb(cell: number, col: number, incoming: number, retention: number): void {
		const { climate, exposure } = this.input;
		const absorbed = incoming * this.absorption * (0.72 + 0.55 * retention);
		const evaporation =
			climate.evapRate *
			(0.25 + 0.75 * exposure.sunlight.data[cell]) *
			(1 + 0.08 * climate.windSpeedMs);
		const depth = absorbed / (this.cellWidth * this.cellHeight);
		this.moisture.data[cell] = depth / (depth + evaporation * (1.35 - 0.65 * retention));
		this.runoff.data[cell] = this.filmOf(incoming - absorbed);
		this.retained.data[cell] = retention;
		this.next[col] += incoming - absorbed;
		this.absorbedLiters += absorbed;
	}

	/** Capillary spread between neighboring columns that conserves water at both wall ends. */
	private spreadLaterally(): void {
		const { next, flux } = this;
		const last = next.length - 1;
		for (let col = 0; col <= last; col++) {
			const sides = next[Math.max(0, col - 1)] + next[Math.min(last, col + 1)];
			flux[col] = next[col] * (1 - 2 * LATERAL_SPREAD) + sides * LATERAL_SPREAD;
		}
	}

	private filmOf(liters: number): number {
		return Math.min(1, liters / this.cellWidth / FULL_FILM);
	}

	private columnAt(u: number, shift: number): number {
		const { cols, width } = this.moisture;
		return Math.min(cols - 1, Math.max(0, Math.floor((u / width) * cols) + shift));
	}
}

/** Spreads each drip line over the cells below it, in liters per cell. */
function spreadDrip(
	lines: readonly DripLine[],
	{ cols, rows, width, height, data }: SurfaceField,
	supply: number
): Float64Array {
	const liters = new Float64Array(data.length);
	const cellAt = (value: number, size: number, count: number) =>
		Math.min(count - 1, Math.max(0, Math.floor((value / size) * count)));
	for (const line of lines) {
		const first = cellAt(line.u0, width, cols);
		const last = cellAt(line.u1, width, cols);
		const row = cellAt(line.v, height, rows);
		const share = (nominalLiters(line) * supply) / (last - first + 1);
		for (let col = first; col <= last; col++) liters[row * cols + col] += share;
	}
	return liters;
}
