/** Authored architectural parameters of the Brutalist facade grammar. */

/** Coordinates in Envelope JSON. The Envelope supplies the seed, datum and floor height. */
export interface BrutalistParams {
	/** Governing architectural system. */
	readonly system: 'monolith' | 'pleat' | 'hypar' | 'continua' | 'overhang' | 'isostatic';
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
	readonly finish: 'smooth' | 'board' | 'hammered';
	/** Cool gray to warm buff, [0, 1]. */
	readonly tone: number;
	/** Fraction of illuminated storeys, [0, 0.3]. */
	readonly glow: number;
}
