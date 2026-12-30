/** Shader tables of the inflorescences: stalk patterns, petal shapes and inks per species (A8). */

import { uniformArray } from 'three/tsl';
import { Color, type Node, Vector4 } from 'three/webgpu';
import { SPECIES_LIST } from '../../../../sim/flora/contracts/species-catalog.ts';
import { AXIS_STALKS, clusterForms, ORGANS, STATIONS } from './cluster-forms.ts';

type ClusterSpecies = keyof typeof clusterForms;

const STALKS = STATIONS + AXIS_STALKS;
/** Columns of the ink table. */
const INKS = { heart: 0, stalk: 1, pale: 2 } as const;

/** Look of one species. */
interface ClusterLook {
	readonly petals: number;
	/** Pointedness of a petal: `0.4` is round, `1.4` a star. */
	readonly point: number;
	/** Swing angle in radians in a full wind. */
	readonly softness: number;
	readonly isPendant: boolean;
	/** sRGB inks of the flower center, the stalks and the paler petal side. */
	readonly inks: readonly [number, number, number];
}

const looks: Readonly<Record<ClusterSpecies, ClusterLook>> = {
	blauregen: {
		...{ petals: 3, point: 0.45, softness: 0.62, isPendant: true },
		inks: [0x5b3f9f, 0x8c9c52, 0xd6c8f0]
	},
	kletterhortensie: {
		...{ petals: 4, point: 0.5, softness: 0.12, isPendant: false },
		inks: [0xa9c35a, 0x7f9a4c, 0xfffaf0]
	},
	'wilder-wein': {
		...{ petals: 5, point: 0.8, softness: 0.34, isPendant: true },
		inks: [0x9dbb4e, 0xd9553f, 0xe6edb0]
	},
	sedum: {
		...{ petals: 5, point: 1.4, softness: 0.05, isPendant: false },
		inks: [0xd9853a, 0xa86a58, 0xffe58a]
	},
	'stadt-linde': {
		...{ petals: 5, point: 0.7, softness: 0.42, isPendant: true },
		inks: [0xd8ab35, 0x9aa653, 0xfbf6cf]
	},
	dachstrauch: {
		...{ petals: 5, point: 0.85, softness: 0.16, isPendant: false },
		inks: [0xb9bf5a, 0x9b5f4d, 0xffffff]
	}
};

const species = Object.keys(clusterForms) as ClusterSpecies[];

/** One stalk of the current species. */
export interface StalkNodes {
	/** `(side, along, outward)` in cluster shares and the number from `ORGANS`. */
	readonly start: Node<'vec4'>;
	/** `(side, along, outward, organ radius)` in cluster shares. */
	readonly end: Node<'vec4'>;
}

/** Shader access to all tables for one material. */
export class ClusterTable {
	/** Table row per catalog species. Species without a pattern use the first row. */
	private readonly rows = uniformArray<'float'>(
		SPECIES_LIST.map(({ id }) => Math.max(0, species.indexOf(id as ClusterSpecies))),
		'float'
	);
	private readonly stalks = uniformArray<'vec4'>(species.flatMap(stalkRows), 'vec4');
	private readonly shapes = uniformArray<'vec4'>(species.map(shapeRow), 'vec4');
	private readonly inks = uniformArray<'vec4'>(species.flatMap(inkRows), 'vec4');

	/** Table row of a `SPECIES_CATALOG` index. */
	rowOf(index: Node<'float'>): Node<'uint'> {
		return this.rows.element(index.add(0.5).toUint()).add(0.5).toUint();
	}

	/** Stalk number `part`; the first `STATIONS` stalks carry organs. */
	stalk(row: Node<'uint'>, part: Node<'float'>): StalkNodes {
		const at = row.mul(STALKS).add(part.add(0.5).toUint()).mul(2).toVar();
		return {
			start: this.stalks.element(at).toVar(),
			end: this.stalks.element(at.add(1)).toVar()
		};
	}

	/** `(petals, pointedness, softness, is pendant)`. */
	shape(row: Node<'uint'>): Node<'vec4'> {
		return this.shapes.element(row).toVar();
	}

	/** Linear RGB of one ink. */
	ink(row: Node<'uint'>, name: keyof typeof INKS): Node<'vec3'> {
		return this.inks.element(row.mul(3).add(INKS[name])).rgb;
	}
}

function stalkRows(id: ClusterSpecies): Vector4[] {
	return clusterForms[id].flatMap(({ start, end, size, organ }) => [
		new Vector4(...start, ORGANS[organ]),
		new Vector4(...end, size)
	]);
}

function shapeRow(id: ClusterSpecies): Vector4 {
	const { petals, point, softness, isPendant } = looks[id];
	return new Vector4(petals, point, softness, isPendant ? 1 : 0);
}

function inkRows(id: ClusterSpecies): Vector4[] {
	return looks[id].inks.map((hex) => new Vector4(...new Color(hex).toArray(), 1));
}
