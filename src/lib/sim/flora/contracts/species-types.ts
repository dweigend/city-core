/** Species records and phenology calendars that all flora layers share. */

/** Species identifiers. The position equals `SpeciesTraits.index`. */
export const SPECIES_IDS = [
	'krustenflechte',
	'polstermoos',
	'fugengras',
	'efeu',
	'wilder-wein',
	'blauregen',
	'kletterhortensie',
	'sedum',
	'dachgras',
	'dachstrauch',
	'stadt-linde',
	'birke'
] as const;

export type SpeciesId = (typeof SPECIES_IDS)[number];

/** Growth form of a species. */
export type SpeciesArchetype = 'pioneer' | 'climbing' | 'deck' | 'tree';

/** Phenology schedule in circular days of the year, in [0, 365). */
export interface PhenologyCalendar {
	readonly flushDay: number;
	readonly greenDay: number;
	readonly turnDay: number;
	readonly dropDay: number;
	readonly dropSpan: number;
	readonly budDay: number;
	readonly bloomDay: number;
	readonly bloomEnd: number;
	readonly fruitDay: number;
	readonly ripeDay: number;
	readonly fruitEnd: number;
}

/** Seasonal sRGB pigments of foliage, blossoms and fruits. */
export interface SpeciesPigments {
	readonly springHex: number;
	readonly summerHex: number;
	readonly autumnHex: number;
	readonly winterHex: number;
	readonly evergreenTint: number;
	readonly flowerHex: number;
	readonly flowerScale: number;
	readonly fruitHex: number;
	readonly fruitScale: number;
}

/** Niche, succession and phenology traits of one urban species. */
export interface SpeciesTraits {
	readonly id: SpeciesId;
	readonly index: number;
	readonly label: string;
	readonly archetype: SpeciesArchetype;
	/** Share of foliage kept over winter: 1 evergreen, 0 deciduous. */
	readonly evergreen: number;
	/** Moisture score in [0, 1] at which the species grows best. */
	readonly moistureOpt: number;
	readonly moistureTol: number;
	/** Light level in [0, 1] at which the species grows best. */
	readonly lightOpt: number;
	readonly lightTol: number;
	/** Least substrate score in [0, 1] that the roots need. */
	readonly substrateMin: number;
	/** Logistic growth per year. */
	readonly growthRate: number;
	/** Leaf area index of a closed canopy. */
	readonly canopyLai: number;
	readonly prefersJoints: boolean;
	/** Cluster form: 0 none, 1 grape, 2 raceme, 3 corymb. */
	readonly clusterKind: 0 | 1 | 2 | 3;
	readonly calendar: PhenologyCalendar;
	readonly pigments: SpeciesPigments;
}

/** Calendar days in the field order of `PhenologyCalendar`. */
type CalendarDays = readonly [
	flushDay: number,
	greenDay: number,
	turnDay: number,
	dropDay: number,
	dropSpan: number,
	budDay: number,
	bloomDay: number,
	bloomEnd: number,
	fruitDay: number,
	ripeDay: number,
	fruitEnd: number
];

/** Builds a frozen calendar from one compact table row. */
export function calendarOf(...days: CalendarDays): PhenologyCalendar {
	const [flushDay, greenDay, turnDay, dropDay, dropSpan, budDay, bloomDay, bloomEnd] = days;
	const [fruitDay, ripeDay, fruitEnd] = days.slice(8);
	const foliage = { flushDay, greenDay, turnDay, dropDay, dropSpan };
	return Object.freeze({ ...foliage, budDay, bloomDay, bloomEnd, fruitDay, ripeDay, fruitEnd });
}
