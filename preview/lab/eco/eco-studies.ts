/** Eco study layouts for standalone world-space volumes and local instanced prototypes. */

import {
	ECO_FAMILIES,
	ECO_SYSTEM_PATTERNS,
	type EcoParams,
	type EcoSystem,
	Envelope,
	type EnvelopePlacement,
	EnvelopeSet,
	grammars,
	type RingInput,
	type VolumeInput
} from '#lib';

export const views = ['campus', 'family', 'studies', 'single', 'district-100'] as const;
export const volumes = ['box', 'tiers', 'drum'] as const;
type View = (typeof views)[number];
type Volume = (typeof volumes)[number];
type Design = readonly [name: string, params: EcoParams];

interface Study {
	/** Nodes to attach to the template scene. */
	readonly buildings: (Envelope | EnvelopeSet)[];
	/** Half extents of the lots in meters, including relief. */
	readonly x: number;
	readonly z: number;
	/** Orbit target elevation in meters. */
	readonly height: number;
}

const { eco } = grammars;
const families: readonly (readonly EcoSystem[])[] = Object.values(ECO_FAMILIES);
const shapes: Record<Volume, VolumeInput> = {
	box: { width: 24, depth: 18, height: 24 },
	drum: { shape: 'cylinder', radius: 10.5, height: 24, segments: 24 },
	tiers: { tiers: [tier(13, 10, 0, 12), tier(9, 7.5, 12, 21), tier(5.5, 5, 21, 27)] }
};

/** Builds a centered gallery. The caller owns scene attachment and removal. */
export function createStudy(view: View, volume: Volume, params: EcoParams): Study {
	const designs = gallery(view, params);
	const shape = shapes[volume];
	if (view === 'district-100') return district(designs, shape);
	const columns = view === 'campus' ? 5 : Math.ceil(designs.length / 2);
	const rows = Math.ceil(designs.length / columns);
	const tiers = new Envelope({ volume: shape }).volume.tiers;
	const buildings = designs.map(([name, design], index) => {
		const row = Math.floor(index / columns);
		const count = Math.min(columns, designs.length - row * columns);
		const x = ((index % columns) - (count - 1) / 2) * 40;
		const z = (row - (rows - 1) / 2) * 46;
		const shifted = tiers.map(
			({ ring, topY, bottomY }): RingInput => ({
				ring: ring.map(([u, v]) => [u + x, v + z]),
				topY,
				bottomY
			})
		);
		return building(name, x || z ? { tiers: shifted } : shape, design);
	});
	return { buildings, x: (columns - 1) * 20 + 15, z: (rows - 1) * 23 + 13, height: 14 };
}

function tier(x: number, z: number, bottomY: number, topY: number): RingInput {
	return {
		ring: [
			[-x, -z],
			[-x, z],
			[x, z],
			[x, -z]
		],
		bottomY,
		topY
	};
}

function building(name: string, volume: VolumeInput, params: EcoParams): Envelope {
	return new Envelope({ name, volume, floorHeight: 3, ...eco.resolve(params) });
}

function gallery(view: View, params: EcoParams): Design[] {
	const { system } = params;
	if (view === 'single') return [['design', params]];
	if (view === 'studies') {
		const presets = Object.entries(eco.presets).filter(([, design]) => design.system === system);
		const patterns = ECO_SYSTEM_PATTERNS[system].map(
			(pattern): Design => [`pattern-${pattern}`, { ...params, pattern }]
		);
		return [...presets, ...patterns];
	}
	const systems =
		view === 'family' ? families.find((group) => group.includes(system)) : families.flat();
	return (systems ?? [system]).map((name) => [name, name === system ? params : eco.presets[name]]);
}

function district(designs: Design[], volume: VolumeInput): Study {
	// One-tenth scale keeps the three camera distance tiers within reach of the overview.
	const placements = designs.flatMap(([prototype], index) =>
		Array.from({ length: 5 }, (_, copy): EnvelopePlacement => {
			const lot = index + copy * designs.length;
			return {
				prototype,
				position: [((lot % 10) - 4.5) * 4, 0, (Math.floor(lot / 10) - 4.5) * 4],
				scale: [0.1, 0.1, 0.1],
				...(copy > 0 && { tone: (copy - 1) / 3 })
			};
		})
	);
	const set = new EnvelopeSet({ name: 'district-100', placements });
	for (const [name, design] of designs) set.add(building(name, volume, design));
	return { buildings: [set], x: 20, z: 20, height: 1.4 };
}
