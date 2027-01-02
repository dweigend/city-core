/** Rasterizes where each species may settle on a wall or deck, and how well it would grow. */

import { isOpenGround } from '../contracts/ground-relief.ts';
import { nearestOpening } from '../contracts/opening-distance.ts';
import { SPECIES_CATALOG } from '../contracts/species-catalog.ts';
import type { SpeciesId } from '../contracts/species-types.ts';
import { sampleField } from '../contracts/surface-field.ts';
import type { PlantingSurface, WallSurface } from '../contracts/surfaces.ts';
import type { SurfaceHydrology } from '../hydrology/hydrology-types.ts';
import { suitability } from './niche.ts';

/** Habitat patches of one surface. Species arrays hold one block of cells per species. */
export interface Habitat {
	readonly surfaceKey: string;
	readonly width: number;
	readonly height: number;
	readonly cols: number;
	readonly rows: number;
	readonly species: readonly SpeciesId[];
	readonly moisture: Float32Array;
	readonly sunlight: Float32Array;
	readonly substrate: Float32Array;
	/** 1 where climbers can root. */
	readonly rootable: Uint8Array;
	/** Suitability per species; -1 where the species cannot settle. */
	readonly suitability: Float32Array;
}

/** Physical state of one patch; `isOpen` is false on openings and edges. */
interface Patch {
	readonly isOpen: boolean;
	readonly isJoint: boolean;
	readonly isRootable: boolean;
	readonly substrate: number;
}

const CELL_SIZE = 0.45;
/** Clear distance in meters to openings and wall edges. */
const OPENING_GAP = 0.22;
const EDGE_GAP = 0.16;
/** Distance in meters to an opening within which climbers root above the wall foot. */
const ROOT_REACH = 0.55;
/** Half width in meters of the habitat along bed and head joints. */
const JOINT_ZONE = { bed: 0.14, head: 0.11 } as const;
/** Moisture from which joint species also grow on plain stone. */
const DAMP = 0.52;
const DECK_SUBSTRATE = 0.36;

/** Habitat of a wall: clear of openings and edges, with joints and rootable zones. */
export function wallHabitat(
	wall: WallSurface,
	hydrology: SurfaceHydrology,
	species: readonly SpeciesId[]
): Habitat {
	return rasterize(wall.key, wall.width, wall.height, hydrology, species, (u, v) => {
		const { distance } = nearestOpening(wall.openings, u, v, ROOT_REACH);
		const edge = Math.min(u, wall.width - u, wall.height - v);
		return {
			isOpen: distance >= OPENING_GAP && edge >= EDGE_GAP,
			isJoint: isAtJoint(wall, u, v),
			isRootable: v <= 1.25 || distance < ROOT_REACH,
			substrate: sampleField(hydrology.retention, u, v) * 0.28 + (v < 0.9 ? 0.25 : 0)
		};
	});
}

/** Habitat of a deck or of open ground inside its planting margin. */
export function deckHabitat(
	surface: PlantingSurface,
	hydrology: SurfaceHydrology,
	species: readonly SpeciesId[]
): Habitat {
	const { key, width, depth, margin } = surface;
	return rasterize(key, width, depth, hydrology, species, (u, v) => ({
		isOpen: Math.min(u, width - u, v, depth - v) >= margin && isOpenGround(surface, u, v),
		isJoint: true,
		isRootable: true,
		substrate: DECK_SUBSTRATE
	}));
}

function rasterize(
	surfaceKey: string,
	width: number,
	height: number,
	hydrology: SurfaceHydrology,
	species: readonly SpeciesId[],
	patchAt: (u: number, v: number) => Patch
): Habitat {
	const cols = Math.max(2, Math.ceil(width / CELL_SIZE));
	const rows = Math.max(2, Math.ceil(height / CELL_SIZE));
	const cells = cols * rows;
	const habitat: Habitat = {
		...{ surfaceKey, width, height, cols, rows, species },
		moisture: new Float32Array(cells),
		sunlight: new Float32Array(cells),
		substrate: new Float32Array(cells),
		rootable: new Uint8Array(cells),
		suitability: new Float32Array(cells * species.length).fill(-1)
	};
	for (let cell = 0; cell < cells; cell++) {
		const u = (((cell % cols) + 0.5) / cols) * width;
		const v = ((Math.floor(cell / cols) + 0.5) / rows) * height;
		const patch = patchAt(u, v);
		habitat.moisture[cell] = sampleField(hydrology.moisture, u, v);
		habitat.sunlight[cell] = sampleField(hydrology.sunlight, u, v);
		habitat.substrate[cell] = patch.substrate;
		habitat.rootable[cell] = patch.isOpen && patch.isRootable ? 1 : 0;
		if (patch.isOpen) scoreSpecies(habitat, cell, patch.isJoint);
	}
	return habitat;
}

function scoreSpecies(habitat: Habitat, cell: number, isJoint: boolean): void {
	const { species, suitability: scores } = habitat;
	const moisture = habitat.moisture[cell];
	const sunlight = habitat.sunlight[cell];
	species.forEach((id, i) => {
		const traits = SPECIES_CATALOG[id];
		if (traits.prefersJoints && !isJoint && moisture <= DAMP) return;
		scores[(i * scores.length) / species.length + cell] = suitability(traits, moisture, sunlight);
	});
}

function isAtJoint({ jointPitch: [pitchU, pitchV] }: WallSurface, u: number, v: number): boolean {
	const toBed = Math.min(v % pitchV, pitchV - (v % pitchV));
	const toHead = Math.min(u % pitchU, pitchU - (u % pitchU));
	return toBed < JOINT_ZONE.bed || toHead < JOINT_ZONE.head;
}
