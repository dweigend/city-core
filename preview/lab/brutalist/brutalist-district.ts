/** Authored Brutalist volumes, shared party walls and the instanced campus layout. */

import {
	type BrutalistParams,
	Envelope,
	type EnvelopePlacement,
	EnvelopeSet,
	grammars,
	rng,
	type Vec3,
	type VolumeInput
} from '#lib';

/** Building studies offered by the Volume menu. */
export const volumeNames = [
	'block',
	'tower',
	'l-form',
	'cylinder',
	'street-row',
	'campus-100'
] as const;

/** A single building, a party-wall study or the instanced campus. */
export type StudyVolume = (typeof volumeNames)[number];

type SingleStudy = Exclude<StudyVolume, 'campus-100' | 'street-row'>;

const singles = {
	block: { width: 24, depth: 17, height: 20.4 },
	tower: { width: 14, depth: 14, height: 41 },
	cylinder: { shape: 'cylinder', radius: 11, height: 23.8, segments: 48 },
	'l-form': {
		ring: [
			[-15, 12],
			[-1, 12],
			[-1, 0],
			[15, 0],
			[15, -12],
			[-15, -12]
		],
		bottomY: 0,
		topY: 20.4
	}
} as const satisfies Record<SingleStudy, VolumeInput>;

const campusPrototypes = {
	block: 'monolith',
	tower: 'pleat',
	'l-form': 'overhang',
	cylinder: 'continua'
} as const satisfies Record<SingleStudy, BrutalistParams['system']>;

const avenueLots = [-96, -76, -55, -36, -17, 17, 36, 55, 76, 96] as const;

/** Creates the four local-origin prototypes and their 100 grounded instances. */
export function buildBrutalistCampus(seed: number): EnvelopeSet {
	const campus = new EnvelopeSet({ name: 'campus-100', placements: campusPlacements(seed) });
	for (const name of Object.keys(campusPrototypes) as SingleStudy[]) {
		const volume = name === 'tower' ? { width: 21, height: 41, depth: 11 } : singles[name];
		campus.add(
			new Envelope({
				name,
				volume,
				floorHeight: 3.4,
				...grammars.brutalist.resolve(campusPrototypes[name])
			})
		);
	}
	return campus;
}

/** Re-derives the layout from stable lot coordinates when the lab seed changes. */
export function campusPlacements(seed: number): EnvelopePlacement[] {
	return avenueLots.flatMap((z) => avenueLots.map((x) => campusLot(seed, x, z)));
}

/** Creates the chosen study with 3.4 m storeys and the active design. */
export function buildBrutalistStudy(
	volume: Exclude<StudyVolume, 'campus-100'>,
	params: BrutalistParams
): Envelope[] {
	const plan = grammars.brutalist.resolve(params);
	if (volume !== 'street-row') {
		return [new Envelope({ name: volume, volume: singles[volume], floorHeight: 3.4, ...plan })];
	}
	return Array.from(
		{ length: 5 },
		(_, i) =>
			new Envelope({ name: `lot-${i + 1}`, volume: streetLot(i), floorHeight: 3.4, ...plan })
	);
}

function campusLot(seed: number, x: number, z: number): EnvelopePlacement {
	const sample = rng(seed, `lot/${x}/${z}`);
	const prototype = campusPrototype(x, z, sample());
	const court = prototype === 'l-form';
	// Quarter turns keep slab towers on the lot and open the L-courts toward the crossing.
	const quarterTurn = court
		? Number(z > 0) + Number(x > 0) * Math.sign(z)
		: Math.floor(sample() * 4);
	const scale = (court ? 0.48 : 0.6) + sample() * 0.08;
	return {
		prototype,
		position: [x, 0, z],
		rotationY: (quarterTurn * Math.PI) / 2,
		scale: [scale, 0.72 + sample() * 0.24, scale],
		tone: 0.18 + sample() * 0.64
	};
}

function campusPrototype(x: number, z: number, sample: number): SingleStudy {
	if (x === -17 && z === 76) return 'cylinder';
	if (x === 17 && z === 55) return 'tower';
	const alongX = Math.abs(z) === 17;
	const alongZ = Math.abs(x) === 17;
	if ((alongX && alongZ) || ((alongX || alongZ) && sample < 0.25)) return 'l-form';
	if (sample > 0.87) return 'tower';
	if (sample > 0.72) return 'cylinder';
	return 'block';
}

function streetLot(index: number): VolumeInput {
	const left = index * 10 - 25;
	const right = left + 10;
	return {
		ring: [
			[left, 5],
			[right, 5],
			[right, -5],
			[left, -5]
		],
		bottomY: 0,
		topY: 17,
		edgeRoles: ['street', index === 4 ? 'side' : 'party', 'side', index === 0 ? 'side' : 'party']
	};
}

/** Camera position and look target in meters, with vertical field of view in degrees. */
export interface StudyPose {
	readonly eye: Vec3;
	readonly target: Vec3;
	readonly fov: number;
}

/** Street-height photograph shared by the block and the attached row. */
export const streetRowPose = { eye: [15, 5, 57], target: [0, 8, 0], fov: 35 } as const;

/** Camera poses used by the block and as defaults for other single volumes. */
export const blockPoses = {
	Hero: { eye: [32, 5, 46], target: [0, 10.1, 0], fov: 34 },
	'Close-up 10 m': { eye: [12, 8.3, 15.1], target: [6, 8.3, 7.1], fov: 37 },
	Aerial: { eye: [32, 34, 43], target: [0, 9.5, 0], fov: 34 },
	Rear: { eye: [-28, 12, -43], target: [0, 10, 0], fov: 35 },
	'Street-Row': streetRowPose
} as const satisfies Readonly<Record<string, StudyPose>>;

/** Camera overrides for authored single volumes and the shared-wall street row. */
export const volumePoses: Partial<Record<StudyVolume, Readonly<Record<string, StudyPose>>>> = {
	tower: {
		Hero: { eye: [46, 7, 75], target: [0, 21, 0], fov: 36 },
		'Close-up 10 m': { eye: [9, 8.3, 14], target: [3, 8.3, 6], fov: 37 },
		Aerial: { eye: [40, 56, 63], target: [0, 20, 0], fov: 36 },
		Rear: { eye: [-44, 13, -70], target: [0, 21, 0], fov: 36 }
	},
	'l-form': {
		Hero: { eye: [36, 16, 44], target: [0, 9.5, 0], fov: 35 },
		'Close-up 10 m': { eye: [-4, 8.3, 19], target: [-10, 8.3, 11], fov: 37 }
	},
	cylinder: { Hero: { eye: [32, 7, 46], target: [0, 11.6, 0], fov: 36 } },
	'street-row': {
		Hero: streetRowPose,
		Aerial: { eye: [28, 28, 55], target: [0, 8, 0], fov: 36 },
		Rear: { eye: [-15, 6, -57], target: [0, 8, 0], fov: 35 }
	}
};
