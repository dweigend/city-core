/** Authored architectural parameters of the Brutalist facade grammar. */

/** The six governing architectural systems, in menu order. */
export const BRUTALIST_SYSTEMS = Object.freeze([
	'monolith',
	'pleat',
	'hypar',
	'continua',
	'overhang',
	'isostatic'
] as const);

/** Governing architectural system. */
export type BrutalistSystem = (typeof BRUTALIST_SYSTEMS)[number];

/** Cast concrete surface finish. */
export type BrutalistFinish =
	| 'smooth'
	| 'board'
	| 'hammered'
	| 'weave'
	| 'aggregate'
	| 'weathering';

/** Dark opaque panes, or a mix of sky-reflecting panes and recessed rooms behind glazing bars. */
export type BrutalistGlass = 'opaque' | 'mixed';

/** Coordinates in Envelope JSON. The Envelope supplies the seed, datum and floor height. */
export interface BrutalistParams {
	/** Governing architectural system. */
	readonly system: BrutalistSystem;
	/** Target bay span in meters, [3.6, 9.6]. */
	readonly bay: number;
	/** Giant-order height in whole storeys, [1, 6]. */
	readonly order: number;
	/** Nominal reveal depth in meters, [0.4, 2.4]. */
	readonly depth: number;
	/** Target calm concrete fraction, [0.35, 0.85]. */
	readonly solid: number;
	/** Opening or form variation with height, [-1, 1]. */
	readonly gradient: number;
	/** Ground storey construction. */
	readonly base: 'battered' | 'piers' | 'arcade';
	/** Crown height in meters, [1.2, 6]. */
	readonly crown: number;
	/** Number of windowless roof cores. */
	readonly cores: 0 | 1 | 2;
	/** Enables the architectural cut. */
	readonly cut: 0 | 1;
	/** Cast concrete surface finish. */
	readonly finish: BrutalistFinish;
	/** Cool gray to warm buff, [0, 1]. */
	readonly tone: number;
	/** Fraction of illuminated storeys, or of rooms in mixed glazing, [0, 0.3]. */
	readonly glow: number;
	/** Glazing optics. */
	readonly glass: BrutalistGlass;
}
