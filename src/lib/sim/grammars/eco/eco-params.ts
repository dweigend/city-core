/** Parameter types and option tables of the eco facade grammar: 20 systems in 6 families. */

import { freezePresets } from '../facade/facade-schema.ts';

/** Architectural systems in catalog order `G01`–`G20`. */
export const ECO_SYSTEMS = Object.freeze([
	'bamboo-arch',
	'hyperboloid',
	'tree-column',
	'bifold-screen',
	'jaali-claustra',
	'rammed-earth',
	'wave-terrace',
	'cohabitation',
	'cable-trellis',
	'bipv-sawtooth',
	'algae-pbr',
	'kinetic-iris',
	'auxetic-skin',
	'cellular-shell',
	'diagrid-exo',
	'pleated-diagrid',
	'bamboo-tubes',
	'chalice-terrace',
	'brick-wave',
	'solar-gallery'
] as const);
export type EcoSystem = (typeof ECO_SYSTEMS)[number];

/** Systems of every construction family; each system belongs to exactly one. */
export const ECO_FAMILIES = Object.freeze({
	timber: Object.freeze([
		'bamboo-arch',
		'hyperboloid',
		'tree-column',
		'bifold-screen',
		'bamboo-tubes'
	] as const),
	earth: Object.freeze(['jaali-claustra', 'rammed-earth', 'brick-wave'] as const),
	terrace: Object.freeze([
		'wave-terrace',
		'cohabitation',
		'cable-trellis',
		'chalice-terrace'
	] as const),
	solar: Object.freeze(['bipv-sawtooth', 'algae-pbr', 'solar-gallery'] as const),
	kinetic: Object.freeze(['kinetic-iris', 'auxetic-skin', 'cellular-shell'] as const),
	exoskeleton: Object.freeze(['diagrid-exo', 'pleated-diagrid'] as const)
}) satisfies Readonly<Record<string, readonly EcoSystem[]>>;
export type EcoFamily = keyof typeof ECO_FAMILIES;

/** Sub-topologies; `auto` selects the first entry of `ECO_SYSTEM_PATTERNS`. */
export const ECO_PATTERNS = Object.freeze([
	'auto',
	'arch',
	'ovoid',
	'vertical',
	'diamond',
	'cross',
	'serpentine',
	'lens',
	'hex',
	'triangle',
	'voronoi',
	'waffle'
] as const);
export type EcoPattern = (typeof ECO_PATTERNS)[number];
/** Pattern that a system can build. */
export type EcoTopology = Exclude<EcoPattern, 'auto'>;

/** Topologies that each system supports, its natural one first. */
export const ECO_SYSTEM_PATTERNS: Readonly<Record<EcoSystem, readonly EcoTopology[]>> =
	freezePresets({
		/** Parabola or pointed catenary. */ 'bamboo-arch': ['arch', 'ovoid'],
		/** Ruled lattice, or the same with steeper twist. */ hyperboloid: ['diamond', 'cross'],
		/** Plain Y trees, or trees with crossing neighbors. */ 'tree-column': ['vertical', 'cross'],
		/** Slats, diamond perforation, or a coffered leaf. */
		'bifold-screen': ['vertical', 'diamond', 'waffle'],
		/** Hit-and-miss bond, diamond claustra, or either around arched and ovoid eyes. */
		'jaali-claustra': ['waffle', 'diamond', 'arch', 'ovoid'],
		/** Rectangular, parabolic, or ovoid reveals. */ 'rammed-earth': ['vertical', 'arch', 'ovoid'],
		/** In-phase or diagonally drifting waves. */ 'wave-terrace': ['vertical', 'diamond'],
		/** Weighted Voronoi, hexagonal, or ovoid cavities. */
		cohabitation: ['voronoi', 'hex', 'ovoid'],
		'cable-trellis': ['vertical', 'diamond', 'cross'],
		/** Aligned or half-staggered module courses. */ 'bipv-sawtooth': ['vertical', 'diamond'],
		/** Tube risers, coils, lenses, or a colony of bio-bubbles. */
		'algae-pbr': ['vertical', 'serpentine', 'lens', 'voronoi'],
		'kinetic-iris': ['hex', 'triangle'],
		/** Rotating squares, four-pointed stars, or re-entrant honeycomb. */
		'auxetic-skin': ['waffle', 'cross', 'hex'],
		/** Hexagonal, Voronoi, waffle, or saddle cells. */
		'cellular-shell': ['hex', 'voronoi', 'waffle', 'lens'],
		/** X-diagrid, braced with verticals or horizontals, or an open-building frame. */
		'diagrid-exo': ['diamond', 'cross', 'triangle', 'waffle'],
		/** Overhanging prisms with perforated screens or glazed wintergardens. */
		'pleated-diagrid': ['waffle', 'triangle'],
		/** Alternating cross barrels or clustered forward mouths. */
		'bamboo-tubes': ['ovoid', 'vertical'],
		/** Pure clay chalices, or chalices draped with bio-bubbles. */
		'chalice-terrace': ['arch', 'voronoi'],
		/** Brick wave beside a planter waffle or beside braced frames. */
		'brick-wave': ['waffle', 'cross'],
		/** Full gallery, or alternating double awnings and trellis. */
		'solar-gallery': ['vertical', 'diamond']
	});

/** Scalar fields that drive gradients; see `evalEcoField()`. */
export const ECO_FIELDS = Object.freeze(['up', 'down', 'east', 'west', 'sun', 'wave'] as const);
export type EcoField = (typeof ECO_FIELDS)[number];

/** Ground-floor construction types. */
export const ECO_BASES = Object.freeze(['plinth', 'piloti', 'terrace', 'earthberm'] as const);
export type EcoBase = (typeof ECO_BASES)[number];

/** Roof termination types. */
export const ECO_CROWNS = Object.freeze([
	'overhang',
	'vault',
	'wave',
	'pitch',
	'canopy',
	'greenhouse',
	'park'
] as const);
export type EcoCrown = (typeof ECO_CROWNS)[number];

/** Live shader views (uniform cadence). */
export const ECO_FINISHES = Object.freeze([
	'clay',
	'timber',
	'earth',
	'terracotta',
	'solarpunk'
] as const);
export type EcoFinish = (typeof ECO_FINISHES)[number];

/** Complete authored coordinates of one eco facade design. */
export interface EcoParams {
	/** Architectural system. */
	readonly system: EcoSystem;
	/** Sub-topology; values outside `ECO_SYSTEM_PATTERNS` act as `auto`. */
	readonly pattern: EcoPattern;
	/** Scalar field behind gradients, density, fold angles and porosity. */
	readonly field: EcoField;
	/** Target bay span or cell scale in meters, `[3.0, 9.0]`. */
	readonly bay: number;
	/** Storeys per arch, tree, loggia, trellis or diagrid module, integer `[1, 4]`. */
	readonly order: number;
	/** Depth of relief, reveal, cantilever or exoskeleton zone in meters, `[0.3, 2.4]`. */
	readonly depth: number;
	/** Opaque share, rib thickness or wall mass, `[0.25, 0.85]`. */
	readonly solid: number;
	/** Actuation, porosity, module tilt, culture, pod or sail density, `[0, 1]`. */
	readonly activity: number;
	/** Planter troughs, habitat niches, sky-loggias and park lushness, `[0, 1]`. */
	readonly greenery: number;
	/** Field contrast, `[-1, 1]`; negative values invert `field`. */
	readonly gradient: number;
	/** Ground-floor construction. */
	readonly base: EcoBase;
	/** Roof termination. */
	readonly crown: EcoCrown;
	/** Compass bearing of the sun in degrees, `[0, 360]` (90 = +X east, 180 = +Z south). */
	readonly azimuth: number;
	/** Live shader view. */
	readonly finish: EcoFinish;
	/** Surface tint from cool to warm, `[0, 1]`. */
	readonly tone: number;
	/** Luminance factor of interiors and algae, `[0, 0.3]`. */
	readonly glow: number;
}

/** Default design of the grammar. */
export const ECO_DEFAULTS: Readonly<EcoParams> = Object.freeze({
	system: 'bamboo-arch',
	pattern: 'auto',
	field: 'sun',
	bay: 4.2,
	order: 1,
	depth: 1.1,
	solid: 0.55,
	activity: 0.45,
	greenery: 0.45,
	gradient: 0.25,
	base: 'plinth',
	crown: 'overhang',
	azimuth: 180,
	finish: 'clay',
	tone: 0.5,
	glow: 0.12
});

/** Resolves `auto` and patterns that the system cannot build to its natural topology. */
export function resolveTopology({ system, pattern }: Readonly<EcoParams>): EcoTopology {
	const known = ECO_SYSTEM_PATTERNS[system];
	return known.find((topology) => topology === pattern) ?? known[0];
}
