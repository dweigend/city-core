/** Authored Envelope volumes behind the Volume menu of the Brutalist lab. */

import type { Vec2, VolumeInput } from '#lib';

/** Building studies offered by the Volume menu. */
export const volumeNames = [
	'block',
	'tower',
	'l-form',
	'u-block',
	'trapezoid',
	'stepped',
	'podium-tower',
	'cylinder',
	'pyramid',
	'street-row',
	'campus-100'
] as const;

/** A single building, a party-wall study or the instanced campus. */
export type StudyVolume = (typeof volumeNames)[number];

/** Studies that consist of one Envelope. */
export type SingleStudy = Exclude<StudyVolume, 'campus-100' | 'street-row'>;

/** One Envelope volume per single study, in meters around the origin. */
export const studyVolumes = {
	block: { width: 24, depth: 17, height: 20.4 },
	tower: { width: 14, depth: 14, height: 41 },
	cylinder: { shape: 'cylinder', radius: 11, height: 23.8, segments: 48 },
	pyramid: { shape: 'pyramid', width: 28, depth: 28, height: 23.8 },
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
	},
	'u-block': {
		ring: [
			[-15, 11],
			[-5.5, 11],
			[-5.5, -2],
			[5.5, -2],
			[5.5, 11],
			[15, 11],
			[15, -11],
			[-15, -11]
		],
		bottomY: 0,
		topY: 17
	},
	trapezoid: {
		ring: [
			[-14, 8],
			[14, 8],
			[7, -9],
			[-9, -9]
		],
		bottomY: 0,
		topY: 20.4
	},
	stepped: {
		tiers: [
			{ ring: centeredRect(28, 20), bottomY: 0, topY: 10.2 },
			{ ring: centeredRect(21, 14), bottomY: 10.2, topY: 20.4 },
			{ ring: centeredRect(13, 9), bottomY: 20.4, topY: 34 }
		]
	},
	'podium-tower': {
		tiers: [
			{ ring: centeredRect(30, 22), bottomY: 0, topY: 10.2 },
			{ ring: circle(7.5, 48), bottomY: 10.2, topY: 44.2 }
		]
	}
} as const satisfies Record<SingleStudy, VolumeInput>;

function centeredRect(width: number, depth: number): readonly Vec2[] {
	const x = width / 2;
	const z = depth / 2;
	return [
		[-x, z],
		[x, z],
		[x, -z],
		[-x, -z]
	];
}

function circle(radius: number, segments: number): readonly Vec2[] {
	return Array.from({ length: segments }, (_, i): Vec2 => {
		const angle = (-2 * Math.PI * i) / segments;
		return [Math.cos(angle) * radius, Math.sin(angle) * radius];
	});
}
