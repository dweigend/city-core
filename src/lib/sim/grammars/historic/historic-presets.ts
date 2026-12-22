/** Fourteen reference plates of historicist facades; any pair interpolates via `lerp`. */

import { freezePresets } from '../facade/facade-schema.ts';
import { type HistoricParams, ORNAMENT_DEFAULTS } from './historic-params.ts';

/** Authored coordinates in the column order of the plates below. */
const COLUMNS = [
	'bayWidth',
	'hierarchy',
	'arch',
	'orderSpan',
	'surround',
	'projection',
	'balconyDepth',
	'cornice',
	'gable',
	'lattice',
	'craft',
	'banding',
	'warmth',
	'variation'
] as const satisfies readonly (keyof HistoricParams)[];

/** Complete coordinate sets. */
export const HISTORIC_PRESETS = freezePresets({
	/** Friedrichshain 1875: plaster, Erker on consoles, balcony above, smooth cornice. */
	'berliner-gruenderzeit': plate([
		3.3, 0.8, 0.46, 0.05, 0.8, 0.62, 0.42, 0.62, 0.04, 0.78, 0.04, 0.5, 0.3, 0.12
	]),
	/** Cass Gilbert, Trenton: brick giant-order arcade under a deep bracketed tile eave. */
	'trenton-beaux-arts': plate([4.3, 0.55, 0.56, 1, 0.5, 0.04, 0, 1, 0, 0.3, 0.38, 0.25, 0.8, 0.18]),
	/** Eixample Modernisme: continuous iron galleries, rich surrounds, balustraded parapet. */
	'barcelona-modernisme': plate([
		2.6, 0.7, 0.62, 0.14, 0.92, 0.28, 0.92, 0.55, 0.13, 0.86, 0, 0.42, 0.48, 0.2
	]),
	/** Morgenster and Stellenberg: whitewashed walls, small sash bays, scroll gable. */
	'cape-dutch-baroque': plate([3.7, 0.18, 0.08, 0, 0.32, 0, 0, 0.36, 1, 0.2, 0.15, 0, 0.18, 0.06]),
	/** Paris 1867 pavilion: exposed carpentry, galleries, deep eaves on carved brackets. */
	'swiss-timber-chalet': plate([
		2.8, 0.25, 0.18, 0, 0.18, 0.3, 0.78, 1, 0.66, 0.5, 1, 0.08, 0.44, 0.3
	]),
	/** Polychrome villa: red and white striped brick, half-timber, steep slate roof. */
	'french-polychrome-villa': plate([
		2.9, 0.6, 0.3, 0, 0.6, 0.55, 0.32, 0.78, 0.64, 0.82, 0.58, 0.92, 0.84, 0.2
	]),
	/** Flemish row: stepped brick gables, stone bands, Lombard frieze, terracotta roof. */
	'flemish-stepped-row': plate([
		2.5, 0.45, 0.3, 0, 0.5, 0.12, 0.08, 0.24, 0.8, 0.45, 0, 0.58, 0.7, 0.35
	]),
	/** Westminster Bank: Portland ashlar, fanlit first floor, parapet and slate dormers. */
	'westminster-bank': plate([
		3.6, 0.86, 0.5, 0.18, 0.55, 0, 0, 0.58, 0.38, 0.1, 0, 0.42, 0.02, 0.05
	]),
	/** Weser Renaissance 1882: brick and sandstone aedicules, mansard with iron cresting. */
	'weser-renaissance': plate([
		3, 0.92, 0.44, 0.1, 1, 0.45, 0.18, 0.7, 0.36, 0.94, 0.08, 0.8, 0.68, 0.2
	]),
	/** Bourgogne and Buysschaert plates: corbelled brick, polychrome voussoirs, openwork parapet. */
	'brick-corbel-palazzo': plate([
		3.2, 0.5, 0.36, 0, 0.66, 0, 0.14, 0.16, 0.12, 0.46, 0, 0.78, 0.9, 0.3
	]),
	/** Haussmann boulevard: limestone coursing, iron galleries, zinc mansard with dormers. */
	'haussmann-boulevard': plate([
		2.7, 0.76, 0.38, 0, 0.72, 0.08, 0.66, 0.6, 0.34, 0.92, 0, 0.6, 0.1, 0.08
	]),
	/** Catalan neo-Gothic: pointed heads, linked bays, carved surrounds, open parapet. */
	'catalan-neogothic': plate([
		2.6, 0.56, 0.96, 0.36, 0.86, 0.34, 0.5, 0.4, 0.2, 0.56, 0, 0.34, 0.38, 0.24
	]),
	/** Antwerp mansion: striped brick wings, stone Risalit, stepped dormer gable. */
	'antwerp-neo-renaissance': plate([
		2.8, 0.7, 0.4, 0.2, 0.86, 0.52, 0.4, 0.5, 0.77, 0.82, 0, 1, 0.86, 0.2
	]),
	/** German neo-Baroque: stone shopfront, paired arches, cartouche scroll gable. */
	'german-neo-baroque': plate([
		3, 1, 0.52, 0.3, 0.96, 0.42, 0.56, 0.66, 0.94, 0.8, 0, 0.7, 0.24, 0.1
	])
});

/** Name of a built-in historic preset. */
export type HistoricPresetName = keyof typeof HISTORIC_PRESETS;

type Numbers<Columns extends readonly unknown[]> = { readonly [Index in keyof Columns]: number };

function plate(row: Numbers<typeof COLUMNS>): HistoricParams {
	const authored = Object.fromEntries(COLUMNS.map((name, i) => [name, row[i]]));
	return { ...ORNAMENT_DEFAULTS, ...(authored as Record<(typeof COLUMNS)[number], number>) };
}
