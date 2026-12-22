/** Seven revival plates with sculpted crowns, historicist trim and iron galleries. */

import { type HistoricParams, ORNAMENT_DEFAULTS } from './historic-params.ts';

/** Revival plates; any pair interpolates via `lerp`. */
export const REVIVAL_PRESETS = Object.freeze({
	/** Westminster Bank: Portland ashlar, fanlit first floor, parapet and slate dormers. */
	'westminster-bank': {
		...ORNAMENT_DEFAULTS,
		bayWidth: 3.6,
		hierarchy: 0.86,
		arch: 0.5,
		orderSpan: 0.18,
		surround: 0.55,
		projection: 0,
		balconyDepth: 0,
		cornice: 0.58,
		gable: 0.38,
		lattice: 0.1,
		craft: 0,
		banding: 0.42,
		warmth: 0.02,
		variation: 0.05
	},
	/** Weser Renaissance 1882: brick and sandstone aedicules, mansard with iron cresting. */
	'weser-renaissance': {
		...ORNAMENT_DEFAULTS,
		bayWidth: 3,
		hierarchy: 0.92,
		arch: 0.44,
		orderSpan: 0.1,
		surround: 1,
		projection: 0.45,
		balconyDepth: 0.18,
		cornice: 0.7,
		gable: 0.36,
		lattice: 0.94,
		craft: 0.08,
		banding: 0.8,
		warmth: 0.68,
		variation: 0.2
	},
	/** Bourgogne and Buysschaert plates: corbelled brick, polychrome voussoirs, openwork parapet. */
	'brick-corbel-palazzo': {
		...ORNAMENT_DEFAULTS,
		bayWidth: 3.2,
		hierarchy: 0.5,
		arch: 0.36,
		orderSpan: 0,
		surround: 0.66,
		projection: 0,
		balconyDepth: 0.14,
		cornice: 0.16,
		gable: 0.12,
		lattice: 0.46,
		craft: 0,
		banding: 0.78,
		warmth: 0.9,
		variation: 0.3
	},
	/** Haussmann boulevard: limestone coursing, iron galleries, zinc mansard with dormers. */
	'haussmann-boulevard': {
		...ORNAMENT_DEFAULTS,
		bayWidth: 2.7,
		hierarchy: 0.76,
		arch: 0.38,
		orderSpan: 0,
		surround: 0.72,
		projection: 0.08,
		balconyDepth: 0.66,
		cornice: 0.6,
		gable: 0.34,
		lattice: 0.92,
		craft: 0,
		banding: 0.6,
		warmth: 0.1,
		variation: 0.08
	},
	/** Catalan neo-Gothic: pointed heads, linked bays, carved surrounds, open parapet. */
	'catalan-neogothic': {
		...ORNAMENT_DEFAULTS,
		bayWidth: 2.6,
		hierarchy: 0.56,
		arch: 0.96,
		orderSpan: 0.36,
		surround: 0.86,
		projection: 0.34,
		balconyDepth: 0.5,
		cornice: 0.4,
		gable: 0.2,
		lattice: 0.56,
		craft: 0,
		banding: 0.34,
		warmth: 0.38,
		variation: 0.24
	},
	/** Antwerp mansion: striped brick wings, stone Risalit, stepped dormer gable. */
	'antwerp-neo-renaissance': {
		...ORNAMENT_DEFAULTS,
		bayWidth: 2.8,
		hierarchy: 0.7,
		arch: 0.4,
		orderSpan: 0.2,
		surround: 0.86,
		projection: 0.52,
		balconyDepth: 0.4,
		cornice: 0.5,
		gable: 0.77,
		lattice: 0.82,
		craft: 0,
		banding: 1,
		warmth: 0.86,
		variation: 0.2
	},
	/** German neo-Baroque: stone shopfront, paired arches, cartouche scroll gable. */
	'german-neo-baroque': {
		...ORNAMENT_DEFAULTS,
		bayWidth: 3,
		hierarchy: 1,
		arch: 0.52,
		orderSpan: 0.3,
		surround: 0.96,
		projection: 0.42,
		balconyDepth: 0.56,
		cornice: 0.66,
		gable: 0.94,
		lattice: 0.8,
		craft: 0,
		banding: 0.7,
		warmth: 0.24,
		variation: 0.1
	}
} satisfies Record<string, Readonly<HistoricParams>>);
