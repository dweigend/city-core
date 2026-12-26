/** Assembles Brutalist studies, the attached street row and the instanced campus layout. */

import {
	type BrutalistParams,
	Envelope,
	type EnvelopePlacement,
	EnvelopeSet,
	grammars,
	rng,
	type VolumeInput
} from '#lib';
import { type SingleStudy, type StudyVolume, studyVolumes } from './brutalist-volumes.ts';

const campusPrototypes = {
	block: 'monolith',
	tower: 'pleat',
	'l-form': 'overhang',
	cylinder: 'continua'
} as const satisfies Partial<Record<SingleStudy, BrutalistParams['system']>>;

type CampusPrototype = keyof typeof campusPrototypes;

const avenueLots = [-96, -76, -55, -36, -17, 17, 36, 55, 76, 96] as const;

/** Creates the four local-origin prototypes and their 100 grounded instances. */
export function buildBrutalistCampus(seed: number): EnvelopeSet {
	const campus = new EnvelopeSet({ name: 'campus-100', placements: campusPlacements(seed) });
	for (const name of Object.keys(campusPrototypes) as CampusPrototype[]) {
		const volume = name === 'tower' ? { width: 21, height: 41, depth: 11 } : studyVolumes[name];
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
		return [
			new Envelope({ name: volume, volume: studyVolumes[volume], floorHeight: 3.4, ...plan })
		];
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

function campusPrototype(x: number, z: number, sample: number): CampusPrototype {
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
