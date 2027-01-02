/** Option contracts and validation of `Buildings`: one default design and styles for chosen units. */

import type { CityNodeJSON, CityNodeOptions } from '../city-node.ts';
import { Envelope } from '../envelope/envelope.ts';
import {
	type EnvelopeDesignOptions,
	validateFacade,
	validateParams,
	validateRoofs,
	validateSurfaces
} from '../envelope/envelope-design.ts';
import { validateRules } from '../envelope/grammar-validate.ts';
import { keepEqual } from '../envelope/input-equality.ts';
import { isPlainRecord, validateNumber, validateString } from '../value-validation.ts';

/** Conditions on a `CityUnit`. All given ones must hold; an empty match takes every unit. */
export interface BuildingMatch {
	/** One of `unit.tags`, such as `'low'`, `'mid'` or `'tower'`. */
	readonly tag?: string;
	/** Fewest stories, a positive integer. */
	readonly minFloors?: number;
	/** Most stories, an integer of at least `minFloors`. */
	readonly maxFloors?: number;
	/** Exact `unit.blockKey`. */
	readonly block?: string;
}

/**
 * Complete design for the units that `match` selects. It replaces the default design, so omitted
 * fields take the defaults of `BuildingsOptions` and inherit nothing.
 */
export interface BuildingStyleRule extends EnvelopeDesignOptions {
	readonly match: BuildingMatch;
}

/**
 * Inputs accepted by `new Buildings(...)` and `buildings.setValues(...)`. The flat design fields
 * are those of `Envelope`, except that `roofs` defaults to `true`. Without any, units stay bare.
 */
export interface BuildingsOptions extends CityNodeOptions, EnvelopeDesignOptions {
	/** Exceptions to the default design. The first match wins. A patch replaces the list. */
	readonly styles?: readonly BuildingStyleRule[];
}

/** Inputs-only JSON snapshot produced by `buildings.toJSON()` (A3). */
export interface BuildingsJSON extends CityNodeJSON, EnvelopeDesignOptions {
	readonly kind: 'Buildings';
	readonly styles?: readonly BuildingStyleRule[];
}

/** Resolved design of a unit, with every field set so that it replaces any earlier one. */
export type BuildingDesign = Required<Omit<EnvelopeDesignOptions, 'facade'>> & {
	readonly facade: string | undefined;
};

/** Resolved style rule. */
export interface BuildingStyle {
	readonly match: BuildingMatch;
	readonly design: BuildingDesign;
}

/** Resolved inputs of one `Buildings` node. */
export interface BuildingsInputs {
	readonly design: BuildingDesign;
	readonly styles: readonly BuildingStyle[];
}

export const defaults: BuildingsInputs = Object.freeze({
	design: Object.freeze({
		facade: undefined,
		params: Object.freeze({}),
		rules: Object.freeze({}),
		surfaces: Object.freeze({}),
		roofs: true
	}),
	styles: Object.freeze([])
});

/**
 * Validates a patch. Absent fields keep `current`, as in `Envelope`, and equal inputs return it.
 *
 * @throws RangeError for unknown keys or any design that its facade grammar rejects.
 */
export function readInputs(
	patch: BuildingsOptions,
	current: BuildingsInputs = defaults
): BuildingsInputs {
	assertKeys(patch, OPTION_KEYS, 'Buildings');
	const { styles } = patch;
	return keepEqual(current, {
		design: readDesign(patch, current.design),
		styles: styles === undefined ? current.styles : readStyles(styles)
	});
}

/** Returns the authored non-default inputs only (A3). */
export function serializeInputs({ design, styles }: BuildingsInputs): Omit<BuildingsJSON, 'kind'> {
	return {
		...serializeDesign(design),
		...(styles.length > 0 && {
			styles: styles.map((style) => ({ match: style.match, ...serializeDesign(style.design) }))
		})
	};
}

function readDesign(input: EnvelopeDesignOptions, current: BuildingDesign): BuildingDesign {
	// An own `facade: undefined` clears the grammar; an absent key keeps it.
	const facade = Object.hasOwn(input, 'facade') ? validateFacade(input.facade) : current.facade;
	const { params = current.params, rules, surfaces, roofs } = input;
	const design: BuildingDesign = Object.freeze({
		facade,
		params: validateParams(params, facade),
		rules: rules === undefined ? current.rules : validateRules(rules),
		surfaces: validateSurfaces(surfaces, current.surfaces, facade),
		roofs: roofs === undefined ? current.roofs : validateRoofs(roofs)
	});
	// Derive rule designs eagerly on the default volume so missing param references fail before committing.
	if (Object.keys(design.rules).length > 0) new Envelope(design);
	return design;
}

function readStyles(input: unknown): readonly BuildingStyle[] {
	if (!Array.isArray(input)) throw new RangeError('Buildings styles must be an array');
	return Object.freeze(Array.from(input, (rule, i) => readStyle(rule, `Buildings styles[${i}]`)));
}

function readStyle(rule: unknown, path: string): BuildingStyle {
	assertKeys(rule, RULE_KEYS, path);
	return Object.freeze({
		match: readMatch(rule.match, `${path}.match`),
		design: readDesign(rule, defaults.design)
	});
}

function readMatch(input: unknown, path: string): BuildingMatch {
	assertKeys(input, MATCH_KEYS, path);
	const { tag, block, minFloors, maxFloors } = input;
	const min = minFloors === undefined ? 1 : readFloors(`${path}.minFloors`, minFloors, 1);
	return Object.freeze({
		...(tag !== undefined && { tag: validateString(`${path}.tag`, tag) }),
		...(block !== undefined && { block: validateString(`${path}.block`, block) }),
		...(minFloors !== undefined && { minFloors: min }),
		...(maxFloors !== undefined && { maxFloors: readFloors(`${path}.maxFloors`, maxFloors, min) })
	});
}

function readFloors(path: string, value: unknown, min: number): number {
	return validateNumber(path, value, { type: 'number', min, integer: true });
}

function serializeDesign(design: BuildingDesign): EnvelopeDesignOptions {
	const { facade, params, rules, surfaces, roofs } = design;
	return {
		...(facade !== undefined && { facade }),
		...(Object.keys(params).length > 0 && { params }),
		...(Object.keys(rules).length > 0 && { rules }),
		...(Object.keys(surfaces).length > 0 && { surfaces }),
		...(!roofs && { roofs })
	};
}

function assertKeys(
	input: unknown,
	allowed: ReadonlySet<string>,
	path: string
): asserts input is Record<string, unknown> {
	if (!isPlainRecord(input)) throw new RangeError(`${path} must be a plain object`);
	for (const key of Object.keys(input)) {
		if (!allowed.has(key)) throw new RangeError(`Unknown property ${path}.${key}`);
	}
}

const DESIGN_KEYS = ['facade', 'params', 'rules', 'surfaces', 'roofs'] as const;
const OPTION_KEYS = new Set(['name', 'styles', ...DESIGN_KEYS]);
const RULE_KEYS = new Set(['match', ...DESIGN_KEYS]);
const MATCH_KEYS = new Set(['tag', 'minFloors', 'maxFloors', 'block']);
