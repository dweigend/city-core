/** Seven reference plates of nineteenth-century urban facades as pure coordinates. */

import { type HistoricParams, ORNAMENT_DEFAULTS } from './historic-params.ts';

/** Tenement, civic and vernacular plates; any pair interpolates via `lerp`. */
export const CLASSIC_PRESETS = Object.freeze({
	/** Friedrichshain 1875: plaster, Erker on consoles, balcony above, smooth cornice. */
	'berliner-gruenderzeit': {
		...ORNAMENT_DEFAULTS,
		bayWidth: 3.3,
		hierarchy: 0.8,
		arch: 0.46,
		orderSpan: 0.05,
		surround: 0.8,
		projection: 0.62,
		balconyDepth: 0.42,
		cornice: 0.62,
		gable: 0.04,
		lattice: 0.78,
		craft: 0.04,
		banding: 0.5,
		warmth: 0.3,
		variation: 0.12
	},
	/** Cass Gilbert, Trenton: brick giant-order arcade under a deep bracketed tile eave. */
	'trenton-beaux-arts': {
		...ORNAMENT_DEFAULTS,
		bayWidth: 4.3,
		hierarchy: 0.55,
		arch: 0.56,
		orderSpan: 1,
		surround: 0.5,
		projection: 0.04,
		balconyDepth: 0,
		cornice: 1,
		gable: 0,
		lattice: 0.3,
		craft: 0.38,
		banding: 0.25,
		warmth: 0.8,
		variation: 0.18
	},
	/** Eixample Modernisme: continuous iron galleries, rich surrounds, balustraded parapet. */
	'barcelona-modernisme': {
		...ORNAMENT_DEFAULTS,
		bayWidth: 2.6,
		hierarchy: 0.7,
		arch: 0.62,
		orderSpan: 0.14,
		surround: 0.92,
		projection: 0.28,
		balconyDepth: 0.92,
		cornice: 0.55,
		gable: 0.13,
		lattice: 0.86,
		craft: 0,
		banding: 0.42,
		warmth: 0.48,
		variation: 0.2
	},
	/** Morgenster and Stellenberg: whitewashed walls, small sash bays, scroll gable. */
	'cape-dutch-baroque': {
		...ORNAMENT_DEFAULTS,
		bayWidth: 3.7,
		hierarchy: 0.18,
		arch: 0.08,
		orderSpan: 0,
		surround: 0.32,
		projection: 0,
		balconyDepth: 0,
		cornice: 0.36,
		gable: 1,
		lattice: 0.2,
		craft: 0.15,
		banding: 0,
		warmth: 0.18,
		variation: 0.06
	},
	/** Paris 1867 pavilion: exposed carpentry, galleries, deep eaves on carved brackets. */
	'swiss-timber-chalet': {
		...ORNAMENT_DEFAULTS,
		bayWidth: 2.8,
		hierarchy: 0.25,
		arch: 0.18,
		orderSpan: 0,
		surround: 0.18,
		projection: 0.3,
		balconyDepth: 0.78,
		cornice: 1,
		gable: 0.66,
		lattice: 0.5,
		craft: 1,
		banding: 0.08,
		warmth: 0.44,
		variation: 0.3
	},
	/** Polychrome villa: red and white striped brick, half-timber, steep slate roof. */
	'french-polychrome-villa': {
		...ORNAMENT_DEFAULTS,
		bayWidth: 2.9,
		hierarchy: 0.6,
		arch: 0.3,
		orderSpan: 0,
		surround: 0.6,
		projection: 0.55,
		balconyDepth: 0.32,
		cornice: 0.78,
		gable: 0.64,
		lattice: 0.82,
		craft: 0.58,
		banding: 0.92,
		warmth: 0.84,
		variation: 0.2
	},
	/** Flemish row: stepped brick gables, stone bands, Lombard frieze, terracotta roof. */
	'flemish-stepped-row': {
		...ORNAMENT_DEFAULTS,
		bayWidth: 2.5,
		hierarchy: 0.45,
		arch: 0.3,
		orderSpan: 0,
		surround: 0.5,
		projection: 0.12,
		balconyDepth: 0.08,
		cornice: 0.24,
		gable: 0.8,
		lattice: 0.45,
		craft: 0,
		banding: 0.58,
		warmth: 0.7,
		variation: 0.35
	}
} satisfies Record<string, Readonly<HistoricParams>>);
