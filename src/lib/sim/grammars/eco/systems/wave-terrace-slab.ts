/** Cantilevered slab with an integral planter trough whose depth grows with the cantilever. */

import { MaterialRole } from '../../facade/facade-types.ts';
import { buildMound, moundSection } from '../core/eco-organs.ts';
import type { OrganicSurface } from '../core/eco-surface.ts';

/** One slab along a whole wall, in meters. */
export interface TerraceSpec {
	/** Ascending wall positions of the cross-sections. */
	readonly columns: readonly number[];
	/** Plane of the thermal wall that covers the inner end. */
	readonly back: number;
	/** Floor level of the slab. */
	readonly floor: number;
	/** Largest cantilever; it sets the scale of trough and haunch. */
	readonly reach: number;
	/** Front edge by wall position. */
	readonly edgeAt: (x: number) => number;
	/** Front edge of the slim ledge that crosses a loggia. */
	readonly ledge: number;
	/** Height of the trough at the largest cantilever. */
	readonly trough: number;
	/** Height of the planting, `[0, 1]`. */
	readonly greenery: number;
	/** Whether the slab rests on the ground floor and needs no depth below the floor. */
	readonly isGrounded: boolean;
}

/** Cross-section measures at one wall position. */
interface EdgeProfile {
	readonly edge: number;
	/** Inner face of the trough toward the walkway. */
	readonly inner: number;
	readonly lip: number;
	readonly soil: number;
	/** Lower edge of the slab at the wall and of the trough at the front. */
	readonly root: number;
	readonly toe: number;
}

const SHELL = MaterialRole.accent;
const DECK = MaterialRole.trim;
const LIP = 0.08;
const SLAB = 0.22;
/** Largest width of the soil bed. */
const BED = 0.85;

/** Builds the slab, its trough and the planting; LOD 1 folds the bed out of three faces. */
export function buildTerrace(surface: OrganicSurface, spec: TerraceSpec): void {
	const growth = spec.greenery === 0 ? 0 : 0.1 + 0.45 * spec.greenery;
	if (surface.lod === 0) buildFine(surface, spec, growth);
	else buildCoarse(surface, spec, growth);
}

function buildFine(surface: OrganicSurface, spec: TerraceSpec, growth: number): void {
	const { columns, back, floor } = spec;
	const roles = [DECK, SHELL, SHELL, SHELL, SHELL, SHELL, DECK, DECK, null];
	surface.paint(0.45, 0.2, 0.93);
	surface.sweep(roles, columns, (x) => {
		const { edge, inner, lip, soil, root, toe } = profileOf(spec, x);
		const chamfer = Math.min(0.14, (lip - toe) * 0.3);
		return [
			[back, root],
			[edge - chamfer, toe],
			[edge, toe + chamfer],
			[edge, lip],
			[edge - LIP, lip],
			[edge - LIP, soil],
			[inner, soil],
			[inner, floor],
			[back, floor]
		];
	});
	if (growth === 0) return;
	buildMound(surface, columns, (x) => {
		const { edge, inner, soil } = profileOf(spec, x);
		const width = edge - LIP - inner;
		const rise = growth * Math.min(1, width / 0.5);
		return moundSection(surface, [inner, edge - LIP], soil, rise);
	});
}

function buildCoarse(surface: OrganicSurface, spec: TerraceSpec, growth: number): void {
	const { columns, back, floor } = spec;
	const isPlanted = growth > 0;
	const top = isPlanted ? null : SHELL;
	surface.paint(0.45, 0.2, 0.93);
	surface.sweep([DECK, SHELL, top, DECK, null], columns, (x) => {
		const { edge, inner, lip, root, toe } = profileOf(spec, x);
		return [
			[back, root],
			[edge, toe],
			[edge, lip],
			[inner, lip],
			[back, floor]
		];
	});
	if (!isPlanted) return;
	surface.paint(0.6, 0.73, 0.94);
	surface.sweep([null, SHELL, SHELL], columns, (x) => {
		const { edge, inner, lip } = profileOf(spec, x);
		return [
			[inner, lip],
			[edge, lip],
			[(inner + edge) / 2, lip + growth * Math.min(1, edge - inner)]
		];
	});
}

/** Trough and haunch follow the bending moment: both grow with the cantilever. */
function profileOf(spec: TerraceSpec, x: number): EdgeProfile {
	const { back, floor, reach, edgeAt, ledge, trough, isGrounded } = spec;
	const edge = edgeAt(x);
	const load = Math.min(1, Math.max(0, (edge - ledge) / (reach - ledge)));
	const lip = floor + 0.05 + trough * load;
	const bed = Math.min(BED, (edge - back) * 0.5);
	const drop = isGrounded ? 0 : SLAB;
	return {
		edge,
		inner: edge - LIP - Math.max(0.04, bed * load),
		lip,
		soil: Math.max(floor + 0.01, lip - 0.1),
		// The root stays above the window heads, which would show the open back of the slab.
		root: floor - (isGrounded ? 0.02 : drop + 0.12 * load),
		toe: floor - (isGrounded ? 0.02 : 0.1 + 0.16 * load)
	};
}
