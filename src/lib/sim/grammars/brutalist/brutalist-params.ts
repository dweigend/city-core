/** Authored architectural parameters of the Brutalist facade grammar. */

/** The governing architectural systems, in menu order. */
export const BRUTALIST_SYSTEMS = Object.freeze([
	'monolith',
	'pleat',
	'hypar',
	'continua',
	'overhang',
	'isostatic',
	'cobogo',
	'fabric',
	'acoustic',
	'origami',
	'quasicrystal',
	'foam',
	'trabecular',
	'solar',
	'carved',
	'ziggurat',
	'metabolist'
] as const);

/** Aperture patterns, in menu order; `auto` is the system's own law. */
export const BRUTALIST_PATTERNS = Object.freeze([
	'auto',
	'root',
	'funnel',
	'capsule',
	'octagonal',
	'a15',
	'chladni',
	'moire',
	'voronoi',
	'karst',
	'crystal',
	'cairo',
	'girih',
	'truchet',
	'weave',
	'braid',
	'meander',
	'hexagon',
	'mondrian'
] as const);

/** Cast concrete surface finishes, in menu order and in the layer order of the renderer. */
export const BRUTALIST_FINISHES = Object.freeze([
	'smooth',
	'board',
	'hammered',
	'weave',
	'aggregate',
	'weathering'
] as const);

/** Governing architectural system. */
export type BrutalistSystem = (typeof BRUTALIST_SYSTEMS)[number];

/** Aperture pattern; a system that does not know the named one builds its `auto` law. */
export type BrutalistPattern = (typeof BRUTALIST_PATTERNS)[number];

/** Cast concrete surface finish. */
export type BrutalistFinish = (typeof BRUTALIST_FINISHES)[number];

/** Dark opaque panes, or a mix of sky-reflecting panes and recessed rooms behind glazing bars. */
export type BrutalistGlass = 'opaque' | 'mixed';

/** Coordinates in Envelope JSON. The Envelope supplies the seed, datum and floor height. */
export interface BrutalistParams {
	/** Governing architectural system. */
	readonly system: BrutalistSystem;
	/** Target bay span in meters, [3.2, 9.6]. */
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
	/** Number of architectural cuts, [0, 3]; systems with a single cut read any count as on. */
	readonly cut: 0 | 1 | 2 | 3;
	/** Site latitude in degrees, positive to the north, [-60, 60]. */
	readonly latitude: number;
	/** Rotation of the lot against the site in degrees, [0, 360]. */
	readonly azimuth: number;
	/** Aperture pattern. */
	readonly pattern: BrutalistPattern;
	/**
	 * Relief of the four cell systems, [-1, 1.5]: a negative value raises convex hoods in front of a
	 * recessed wall, 0 keeps straight reveals and a positive one funnels them toward the glass.
	 */
	readonly splay: number;
	/** Cast concrete surface finish. */
	readonly finish: BrutalistFinish;
	/** Cool gray to warm buff, [0, 1]. */
	readonly tone: number;
	/** Fraction of illuminated storeys, or of rooms in mixed glazing, [0, 0.3]. */
	readonly glow: number;
	/** Glazing optics. */
	readonly glass: BrutalistGlass;
}

/** The Monolith reference plate, which completes every other plate and every partial design. */
export const MONOLITH = {
	system: 'monolith',
	bay: 3.6,
	order: 1,
	depth: 1.85,
	solid: 0.72,
	gradient: 0.3,
	base: 'battered',
	crown: 1.2,
	cores: 1,
	cut: 1,
	latitude: 52,
	azimuth: 0,
	pattern: 'auto',
	splay: 0,
	finish: 'smooth',
	tone: 0.35,
	glow: 0.1,
	glass: 'opaque'
} as const satisfies BrutalistParams;
