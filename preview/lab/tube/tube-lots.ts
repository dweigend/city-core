/** Authored Tube studies in meters. Layout and appearance can be resolved without meshing. */

import { grammars, type TubeParams, type TubePresetName, type VolumeInput } from '#lib';

/** View menu in startup order. */
export const modes = [
	'shapes',
	'hero',
	'hybrids',
	'seed-grid',
	'morph',
	'lineup',
	'layers',
	'block',
	'silhouette',
	'lod'
] as const;
/** A single gallery layout. */
export type Mode = (typeof modes)[number];

/** Editable starting choices shared by the panel and study builder. */
export interface Options {
	/** Active gallery. */
	mode: Mode;
	/** Source proportions and design. */
	preset: TubePresetName;
	/** Destination of the seven-stop strip. */
	morphTarget: TubePresetName;
	/** Use one reference box for comparisons. */
	sameBox: boolean;
}

/** One prototype and its center on the gallery floor. */
export interface Lot {
	/** Local shape in meters. */
	volume: VolumeInput;
	/** Complete design including the live look. */
	params: TubeParams;
	/** East and south offsets in meters. */
	x: number;
	z: number;
}

const { tube } = grammars;
const box = { width: 24, depth: 24, height: 18 };
const sphere = { shape: 'sphere', radius: 11, segments: 16, rings: 10 } as const;
const pyramid = { shape: 'pyramid', width: 24, depth: 24, height: 22, topScale: 0.25 } as const;
const forms: Record<TubePresetName, typeof box> = {
	pompidou: { width: 36, depth: 18, height: 18 },
	'fluted-ducts': { width: 26, depth: 19, height: 12 },
	'service-tower': { width: 18, depth: 16, height: 36 },
	'braced-tower': { width: 16, depth: 16, height: 48 },
	'corrugated-ducts': { width: 24, depth: 16, height: 15 },
	'space-frame': { width: 26, depth: 20, height: 12 }
};

/** Resolve the selected gallery, keeping manual edits across its different designs. */
export function lots(
	options: Options,
	params: TubeParams,
	seed: number,
	edits: Partial<TubeParams>
): Lot[] {
	const { mode, preset, morphTarget, sameBox } = options;
	const volume = sameBox ? box : forms[preset];
	const base = { params, volume, x: 0, z: 0 };
	const sample = (i: number) => ({ ...tube.sample((seed + i) >>> 0), ...edits });
	switch (mode) {
		case 'hero':
			return [base];
		case 'shapes':
			return [sphere, pyramid, { width: 20, depth: 20, height: 20 }].map((volume, i) => ({
				...base,
				volume,
				x: (i - 1) * 36
			}));
		case 'seed-grid':
			return grid(params);
		case 'hybrids':
			return strip(6, sample);
		case 'morph':
			return strip(7, (i) => tube.lerp(params, tube.presets[morphTarget], i / 6));
		case 'layers':
		case 'lod':
			return [-1, 0, 1].map((offset) => ({
				...base,
				x: offset * (volume.width + 12),
				z: mode === 'lod' ? -offset * 24 : 0
			}));
		case 'block':
			return block.map(([name, x, z, volume], i) => ({
				x,
				z,
				volume,
				params: name ? { ...tube.presets[name], ...edits } : sample(i)
			}));
		default:
			return lineup(sameBox, edits);
	}
}

function strip(count: number, design: (index: number) => TubeParams): Lot[] {
	return Array.from({ length: count }, (_, i) => ({
		volume: box,
		params: design(i),
		x: (i - (count - 1) / 2) * 36,
		z: 0
	}));
}

function lineup(sameBox: boolean, edits: Partial<TubeParams>) {
	let edge = 0;
	const row = (Object.keys(forms) as TubePresetName[]).map((name) => {
		const volume = sameBox ? box : forms[name];
		const x = edge + volume.width / 2;
		edge += volume.width + 12;
		return { volume, x, z: 0, params: { ...tube.presets[name], ...edits } };
	});
	return row.map((lot) => ({ ...lot, x: lot.x - (edge - 12) / 2 }));
}

function tier(radius: number, bottomY: number, topY: number) {
	return {
		ring: [
			[-radius, radius],
			[radius, radius],
			[radius, -radius],
			[-radius, -radius]
		] as const,
		bottomY,
		topY
	};
}

const party = { width: 20, depth: 16 };
const block: [TubePresetName | null, number, number, VolumeInput][] = [
	[null, -36, -36, pyramid],
	['braced-tower', 0, -36, forms['braced-tower']],
	[null, 36, -36, sphere],
	['service-tower', -36, 0, { shape: 'cylinder', radius: 10.5, height: 24, segments: 24 }],
	[null, 0, 0, { tiers: [tier(13, 0, 12), tier(9, 12, 21), tier(5, 21, 27)] }],
	['space-frame', 36, 0, { width: 21, depth: 18, height: 12, bottomY: 3 }],
	[
		'corrugated-ducts',
		-36,
		36,
		{ ...party, height: 12, edgeRoles: ['street', 'party', 'court', 'side'] }
	],
	[
		'fluted-ducts',
		-16,
		36,
		{ ...party, height: 9, edgeRoles: ['street', 'side', 'court', 'party'] }
	],
	[
		'pompidou',
		25,
		36,
		{
			ring: [
				[-14, 12],
				[14, 12],
				[14, 0],
				[2, 0],
				[2, -12],
				[-14, -12]
			],
			bottomY: 0,
			topY: 16
		}
	]
];

function grid(params: TubeParams) {
	return Array.from({ length: 9 }, (_, i) => ({
		params,
		volume: box,
		x: ((i % 3) - 1) * 36,
		z: (Math.floor(i / 3) - 1) * 38
	}));
}
