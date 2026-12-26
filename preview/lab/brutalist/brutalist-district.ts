/** Authored Brutalist volumes and shared party walls for the Brutalist lab. */

import { type BrutalistParams, Envelope, grammars, type VolumeInput } from '#lib';

/** Building studies offered by the Volume menu. */
export const volumeNames = ['block', 'tower', 'l-form', 'cylinder', 'street-row'] as const;

/** A single building or a party-wall study. */
export type StudyVolume = (typeof volumeNames)[number];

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
} as const satisfies Record<Exclude<StudyVolume, 'street-row'>, VolumeInput>;

/** Creates the chosen study with 3.4 m storeys and the active design. */
export function buildBrutalistStudy(volume: StudyVolume, params: BrutalistParams): Envelope[] {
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
