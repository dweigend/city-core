/** Typed constructors for the rule fragments that the built-in recipes share. */

import type * as rules from '../../envelope/grammar-rules.ts';

type Piece = rules.Piece;
type SplitRule = rules.SplitRule;
type PartRule = rules.PartRule;

/** Slope guard preventing pinched openings on near-horizontal roof or pole faces. */
export const SAFE_SLOPE = { tilt: { min: -55, max: 55 } } as const;
/** Guard for faces wide and upright enough to carry openings. */
export const WINDOW_GUARD = { span: { min: 0.9 }, ...SAFE_SLOPE } as const;

/** Splits a scope horizontally into labeled pieces. */
export function splitX(...parts: readonly Piece[]): SplitRule {
	return { split: 'x', parts };
}

/** Splits a scope vertically into labeled pieces, from bottom to top. */
export function splitY(...parts: readonly Piece[]): SplitRule {
	return { split: 'y', parts };
}

/** Splits a scope horizontally into one elastic piece between two equal edges. */
export function flanked(edge: string, size: rules.Size, middle: string): SplitRule {
	return splitX([edge, size], [middle, '1fr'], [edge, size]);
}

/** Repeats labeled pieces along one axis. */
export function repeat(
	axis: rules.Axis,
	options: Omit<rules.RepeatRule, 'repeat' | 'parts'>,
	...parts: readonly Piece[]
): rules.RepeatRule {
	return { repeat: axis, ...options, parts };
}

/** Repeats floors of the Envelope's story height; slivers and voids carry the `margin` label. */
export function floors(floor: string, margin: string): rules.RepeatRule {
	return {
		...repeat('y', { datum: true, index: 'floor' }, [floor, { attr: 'floorHeight' }]),
		margin
	};
}

/** Leaves an upper transom of `size` above the glazing. */
export function transom(size: rules.Size): SplitRule {
	return splitY(['Glazing', '1fr'], ['Glazing', size]);
}

/** Applies `rule` where `WINDOW_GUARD` holds, else the label of a solid piece. */
export function windowed(rule: SplitRule | rules.PickRule, solid: string): readonly rules.Rule[] {
	return [{ when: WINDOW_GUARD, ...rule }, { use: solid }];
}

/** Ground floors: `street` on wide frontages, `compact` on the first facet of curved walls. */
export function ground(street: string, compact: string): readonly rules.Rule[] {
	const narrow = { smoothEdge: true, span: { min: 1.4 }, ...SAFE_SLOPE };
	return [
		{ when: { floor: 0, edgeRole: 'street', span: { min: 6 }, ...SAFE_SLOPE }, use: street },
		{ when: { floor: 0, edgeIndex: 0, ...narrow }, use: compact }
	];
}

/** Floor row under one piece of fixed height. */
export function topped(piece: Piece): SplitRule {
	return splitY(['Row', '1fr'], piece);
}

/** Closes the top floor with a parapet (terrace) or `crown` (roof); `lower` rules cover the rest. */
export function crowned(
	parapet: number,
	crown: Piece,
	...lower: readonly rules.Rule[]
): readonly rules.Rule[] {
	return [
		{ when: { floorFromTop: 0, isTerrace: true }, ...topped(['Parapet', parapet]) },
		{ when: { floorFromTop: 0 }, ...topped(crown) },
		...lower
	];
}

/** Solid that projects `depth` meters. */
export function box(material: string, depth: number): PartRule {
	return { part: 'box', material, depth };
}

/** Course that projects `depth` meters and follows the corner mitres. */
export function band(material: string, depth: number): PartRule {
	return { part: 'band', material, depth };
}

/** Solid or course that leans from `offset` at its foot to `topOffset` at its head, in meters. */
export function leaning(
	part: 'box' | 'band',
	material: string,
	offset: number,
	topOffset: number,
	depth: number
): PartRule {
	return { part, material, offset, topOffset, depth };
}

/** Framed opening with its pane, frame and reveal materials and metric sizes. */
export function opening(
	material: string,
	frameMaterial: string,
	revealMaterial: string,
	sizes: Pick<PartRule, 'frame' | 'sill' | 'reveal' | 'depth'>
): PartRule {
	return { part: 'opening', material, frameMaterial, revealMaterial, ...sizes };
}
