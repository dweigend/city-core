/**
 * Thirty years of colonization on one surface. Founders settle on suitable patches, spread to
 * their neighbors, build substrate, shade each other and compete. The result is one life interval
 * per plant cohort, so the live year never needs a new simulation (A6, A8).
 */

import { clamp } from 'three/src/math/MathUtils.js';
import { hashSeed, rng } from '../../seeded-random.ts';
import type { Cohort } from '../contracts/cohort.ts';
import { SPECIES_CATALOG } from '../contracts/species-catalog.ts';
import type { SpeciesTraits } from '../contracts/species-types.ts';
import type { Habitat } from './habitat.ts';
import { relateSpecies, type SpeciesRelations, suitability } from './niche.ts';
import { SUCCESSION_HORIZON } from './timeline.ts';

/** Cover at which a cohort counts as established and below which it has died out. */
const COVER = { established: 0.22, extinct: 0.1 } as const;
/** Lowest suitability on which a founder can settle. */
const FOUNDER_SUITABILITY = 0.34;
const SPREAD = 0.42;
const COMPETITION = 0.72;
/** Yearly substrate gain per unit of ground cover. */
const SOIL_GAIN = 0.032 * 0.68;
const DIEBACK = 0.045;
/** Light extinction per leaf area index (Beer-Lambert). */
const EXTINCTION = 0.55;
/** Year from which climbers can grow. */
const CLIMBER_YEAR = 5;
/** Leaf area index below which a species belongs to the ground layer. */
const GROUND_LAYER_LAI = 0.6;

/** Simulates one surface and returns the cohorts that established themselves. */
export function simulateSurface(habitat: Habitat, seed: number): Cohort[] {
	const succession = new SurfaceSuccession(habitat, seed);
	for (let year = 1; year <= SUCCESSION_HORIZON; year++) succession.step(year);
	return succession.cohorts();
}

class SurfaceSuccession {
	private readonly species: readonly SpeciesTraits[];
	private readonly relations: SpeciesRelations;
	private readonly soilGain: readonly number[];
	private readonly cells: number;
	/** Patches where at least one species can settle. All others stay bare forever. */
	private readonly openCells: readonly number[];
	private readonly substrate: Float32Array;
	private readonly birth: Float32Array;
	private readonly death: Float32Array;
	private readonly peak: Float32Array;
	private readonly here: Float64Array;
	private cover: Float32Array;
	private next: Float32Array;

	constructor(
		private readonly habitat: Habitat,
		seed: number
	) {
		const size = habitat.suitability.length;
		this.species = habitat.species.map((id) => SPECIES_CATALOG[id]);
		this.relations = relateSpecies(habitat.species);
		this.soilGain = this.species.map(soilBuilding);
		this.cells = habitat.cols * habitat.rows;
		this.openCells = openCellsOf(habitat);
		this.substrate = habitat.substrate.slice();
		this.birth = new Float32Array(size);
		this.death = new Float32Array(size);
		this.peak = new Float32Array(size);
		this.here = new Float64Array(this.species.length);
		this.cover = new Float32Array(size);
		this.next = new Float32Array(size);
		this.species.forEach((_, i) => {
			this.settleFounders(i, seed);
		});
	}

	/** Advances all patches by one year. */
	step(year: number): void {
		const { cells, species, here, cover, substrate } = this;
		for (const cell of this.openCells) {
			let builders = 0;
			for (let i = 0; i < species.length; i++) {
				here[i] = cover[i * cells + cell];
				builders += here[i] * this.soilGain[i];
			}
			substrate[cell] = Math.min(1, substrate[cell] + SOIL_GAIN * builders);
			for (let i = 0; i < species.length; i++) this.growSpecies(i, cell, year);
		}
		[this.cover, this.next] = [this.next, this.cover];
	}

	/** One record per established species and patch. */
	cohorts(): Cohort[] {
		const { cells, species, birth } = this;
		const cohorts: Cohort[] = [];
		for (let i = 0; i < cells * species.length; i++) {
			const cell = Math.floor(i / species.length);
			const index = i % species.length;
			const at = index * cells + cell;
			if (birth[at] > 0) cohorts.push(this.cohortAt(at, cell, species[index].id));
		}
		return cohorts;
	}

	private settleFounders(index: number, seed: number): void {
		const { surfaceKey, suitability: scores, rootable } = this.habitat;
		const { id, archetype } = this.species[index];
		const isPioneer = archetype === 'pioneer';
		const [chance, start] = isPioneer ? [0.24, 0.14] : [0.2, 0.05];
		for (let cell = 0; cell < this.cells; cell++) {
			const score = scores[index * this.cells + cell];
			if (score < FOUNDER_SUITABILITY || (archetype === 'climbing' && !rootable[cell])) continue;
			const roll = rng(hashSeed(seed, 'founder', `${surfaceKey}/${cell}/${id}`))();
			if (roll < chance * score) this.cover[index * this.cells + cell] = start + 0.08 * score;
		}
	}

	private growSpecies(index: number, cell: number, year: number): void {
		const { habitat, here, substrate } = this;
		const at = index * this.cells + cell;
		const species = this.species[index];
		const isWaiting = species.archetype === 'climbing' && year < CLIMBER_YEAR;
		if (habitat.suitability[at] < 0 || substrate[cell] < species.substrateMin || isWaiting) {
			this.next[at] = this.cover[at];
			return;
		}
		const source = here[index] + SPREAD * this.neighborCover(index, cell);
		if (source === 0) {
			// Nothing grows here or next door, so the niche math below would also give zero.
			this.next[at] = 0;
			this.recordLife(at, 0, year);
			return;
		}
		const { crowding, shade } = this.pressureOn(index);
		const light = habitat.sunlight[cell] * Math.exp(-EXTINCTION * shade);
		const fit = suitability(species, habitat.moisture[cell], light);
		const growth = species.growthRate * fit * source * Math.max(-0.2, 1 - COMPETITION * crowding);
		const cover = clamp(here[index] + growth - DIEBACK * (1 - fit) * here[index], 0, 1);
		this.next[at] = cover;
		this.recordLife(at, cover, year);
	}

	/** Competition and leaf area that the other species of the current patch put on one species. */
	private pressureOn(index: number): { readonly crowding: number; readonly shade: number } {
		const { here, relations } = this;
		const row = index * here.length;
		let crowding = 0;
		let shade = 0;
		for (let i = 0; i < here.length; i++) {
			crowding += relations.competition[row + i] * here[i];
			shade += here[i] * relations.shade[row + i];
		}
		return { crowding, shade };
	}

	private neighborCover(index: number, cell: number): number {
		const { cover, cells } = this;
		const { cols } = this.habitat;
		const at = index * cells + cell;
		const col = cell % cols;
		let sum = 0;
		let count = 0;
		if (col > 0) {
			sum += cover[at - 1];
			count++;
		}
		if (col + 1 < cols) {
			sum += cover[at + 1];
			count++;
		}
		if (cell >= cols) {
			sum += cover[at - cols];
			count++;
		}
		if (cell + cols < cells) {
			sum += cover[at + cols];
			count++;
		}
		return sum / count;
	}

	private recordLife(at: number, cover: number, year: number): void {
		const { birth, death, peak } = this;
		peak[at] = Math.max(peak[at], cover);
		if (birth[at] === 0 && cover >= COVER.established) birth[at] = year;
		if (birth[at] > 0 && death[at] === 0 && cover < COVER.extinct) death[at] = year;
	}

	private cohortAt(at: number, cell: number, speciesId: SpeciesTraits['id']): Cohort {
		const { surfaceKey, cols, rows, width, height, sunlight, moisture } = this.habitat;
		const col = cell % cols;
		const row = Math.floor(cell / cols);
		const birthYear = this.birth[at];
		const death = this.death[at];
		return {
			key: `${surfaceKey}/${col}:${row}/${speciesId}`,
			speciesId,
			surfaceKey,
			u: ((col + 0.5) / cols) * width,
			v: ((row + 0.5) / rows) * height,
			birthYear,
			matureYear: Math.min(SUCCESSION_HORIZON, birthYear + 3.5),
			declineYear: death > 0 ? Math.max(birthYear + 2, death - 2.5) : SUCCESSION_HORIZON + 8,
			deathYear: death > 0 ? death : SUCCESSION_HORIZON + 12,
			vigor: this.peak[at],
			sunlight: sunlight[cell],
			moisture: moisture[cell]
		};
	}
}

function openCellsOf({ cols, rows, suitability: scores }: Habitat): number[] {
	const cells = cols * rows;
	const open: number[] = [];
	for (let cell = 0; cell < cells; cell++) {
		let at = cell;
		while (at < scores.length && scores[at] < 0) at += cells;
		if (at < scores.length) open.push(cell);
	}
	return open;
}

/** Only the ground layer traps dust and litter, and species of damp sites hold more of it. */
function soilBuilding({ canopyLai, moistureOpt }: SpeciesTraits): number {
	return canopyLai < GROUND_LAYER_LAI ? 0.6 + moistureOpt : 0;
}
