/**
 * Boundary validation and deep-freezing for `Envelope` parameters and `RuleMap` definitions.
 * Enforces closed key vocabularies, prototype-key safety, and descriptive `RangeError` paths.
 */

import { isPlainRecord } from '../value-validation.ts';
import { validatePart, validatePick, validateUse } from './grammar-part.ts';
import {
	isRef,
	type PickRule,
	type Piece,
	type RepeatRule,
	type Rule,
	type RuleMap,
	type RuleOptions,
	type Size,
	type SplitRule,
	type StackRule
} from './grammar-rules.ts';
import {
	assertAllowedKeys,
	assertSafeKey,
	freezeRef,
	validateRuleAttrs,
	validateStack,
	validateWhen
} from './grammar-when-validate.ts';
import { parseSizeToken } from './split-axis.ts';

const VALID_FITS = new Set<string>(['stretch', 'module', 'center', 'pack']);
const VALID_VARY = new Set<string>(['unit', 'wall', 'floor', 'bay', 'each']);
const VALID_INDEX = new Set<string>(['floor', 'bay']);
const RULE_OPS = ['split', 'repeat', 'pick', 'stack', 'use', 'part'] as const;
const AXIS_RULE_KEYS = ['when', 'role', 'attrs', 'parts'];
const SPLIT_KEYS = new Set([...AXIS_RULE_KEYS, 'split', 'clip']);
const REPEAT_OPTIONS = [
	'fit',
	'margin',
	'topMargin',
	'index',
	'datum',
	'vary',
	'stations'
] as const;
const REPEAT_KEYS = new Set([...AXIS_RULE_KEYS, ...REPEAT_OPTIONS, 'repeat', 'minSize', 'stagger']);

/** Validates a declarative `RuleMap` and returns a deep-frozen copy. */
export function validateRules(rules: RuleMap): RuleMap {
	if (!isPlainRecord(rules)) {
		throw new RangeError('Envelope rules must be a plain object');
	}
	const out: Record<string, Rule | readonly Rule[]> = {};
	for (const [label, entry] of Object.entries(rules)) {
		assertSafeKey(label, `Rule '${label}'`);
		out[label] = validateEntry(label, entry);
	}
	return Object.freeze(out);
}

function validateEntry(label: string, entry: Rule | readonly Rule[]): Rule | readonly Rule[] {
	if (!Array.isArray(entry)) return validateRule(entry as Rule, label);
	if (entry.length === 0) throw new RangeError(`Rule '${label}' array must not be empty`);
	return Object.freeze(entry.map((rule, i) => validateRule(rule, `${label}[${i}]`)));
}

function validateRule(rule: Rule, path: string): Rule {
	if (!rule || typeof rule !== 'object' || Array.isArray(rule)) {
		throw new RangeError(`Rule '${path}' must be an object`);
	}
	const base = validateRuleBase(rule, path);
	const ops = RULE_OPS.filter((key) => Object.hasOwn(rule, key));
	if (ops.length !== 1) {
		throw new RangeError(
			`Rule '${path}' must define exactly one operation (split, repeat, pick, stack, use, or part)`
		);
	}
	const op = ops[0];
	if (op === 'split') return validateSplit(rule as SplitRule & Rule, path, base);
	if (op === 'repeat') return validateRepeat(rule as RepeatRule & Rule, path, base);
	if (op === 'pick') return validatePick(rule as PickRule & Rule, path, base);
	if (op === 'stack') return validateStack(rule as StackRule & Rule, path, base);
	if (op === 'use') return validateUse(rule as { readonly use: unknown } & Rule, path, base);
	return validatePart(rule as Rule & { readonly part: never }, path, base);
}

function validateRuleBase(rule: Rule, path: string): RuleOptions {
	const out: { when?: Rule['when']; role?: string; attrs?: Rule['attrs'] } = {};
	if (rule.when !== undefined) out.when = validateWhen(rule.when, `${path}.when`);
	if (rule.role !== undefined) {
		if (typeof rule.role !== 'string') throw new RangeError(`Rule '${path}.role' must be a string`);
		out.role = rule.role;
	}
	if (rule.attrs !== undefined) out.attrs = validateRuleAttrs(rule.attrs, `${path}.attrs`);
	return out;
}

function validateSplit(rule: SplitRule & Rule, path: string, base: RuleOptions): Rule {
	assertAllowedKeys(rule, SPLIT_KEYS, `Rule '${path}'`);
	validateAxis(rule.split, path);
	if (rule.clip !== undefined && typeof rule.clip !== 'boolean') {
		throw new RangeError(`Rule '${path}.clip' must be a boolean`);
	}
	const parts = validatePieces(rule.parts, path);
	return Object.freeze({
		...base,
		split: rule.split,
		parts,
		...(rule.clip !== undefined ? { clip: rule.clip } : {})
	});
}

function validateRepeat(rule: RepeatRule & Rule, path: string, base: RuleOptions): Rule {
	assertAllowedKeys(rule, REPEAT_KEYS, `Rule '${path}'`);
	validateAxis(rule.repeat, path);
	const parts = validatePieces(rule.parts, path);
	const fit = rule.fit ?? 'stretch';
	validateRepeatEnums(rule, fit, path);
	const options = Object.fromEntries(
		REPEAT_OPTIONS.filter((key) => rule[key] !== undefined).map((key) => [key, rule[key]])
	);
	const extras = validateRepeatExtras(rule, fit, parts.length, path);
	return Object.freeze({ ...base, repeat: rule.repeat, parts, ...options, ...extras });
}

function validateRepeatEnums(rule: RepeatRule, fit: string, path: string): void {
	if (!VALID_FITS.has(fit)) throw new RangeError(`Rule '${path}' has invalid fit '${String(fit)}'`);
	if (rule.index !== undefined && !VALID_INDEX.has(rule.index)) {
		throw new RangeError(`Rule '${path}' index must be 'floor' or 'bay'`);
	}
	if (rule.vary !== undefined && !VALID_VARY.has(rule.vary)) {
		throw new RangeError(`Rule '${path}' has invalid vary '${String(rule.vary)}'`);
	}
	for (const field of ['datum', 'stations'] as const) {
		const value = rule[field];
		if (value !== undefined && typeof value !== 'boolean') {
			throw new RangeError(`Rule '${path}.${field}' must be a boolean`);
		}
	}
	for (const field of ['margin', 'topMargin'] as const) {
		const value = rule[field];
		if (value !== undefined && (typeof value !== 'string' || value.length === 0)) {
			throw new RangeError(`Rule '${path}.${field}' must be a non-empty string`);
		}
	}
}

function validateRepeatExtras(
	rule: RepeatRule,
	fit: string,
	partCount: number,
	path: string
): { readonly minSize?: Size; readonly stagger?: Size } {
	if (rule.datum && (rule.repeat !== 'y' || partCount !== 1)) {
		throw new RangeError(`Rule '${path}' datum: true is only allowed on repeat: 'y' with 1 part`);
	}
	if (rule.stations && (rule.repeat !== 'y' || partCount !== 1 || rule.datum || fit === 'pack')) {
		throw new RangeError(
			`Rule '${path}' stations: true requires repeat: 'y', 1 part, and no datum or pack`
		);
	}
	if (rule.stagger !== undefined && (rule.datum || fit === 'pack')) {
		throw new RangeError(`Rule '${path}' stagger cannot be combined with datum or pack`);
	}
	return {
		...(rule.minSize !== undefined ? { minSize: cloneSize(rule.minSize, `${path}.minSize`) } : {}),
		...(rule.stagger !== undefined ? { stagger: cloneSize(rule.stagger, `${path}.stagger`) } : {})
	};
}

function validatePieces(parts: readonly Piece[], path: string): readonly Piece[] {
	if (!Array.isArray(parts) || parts.length === 0) {
		throw new RangeError(`Rule '${path}' requires a non-empty parts array`);
	}
	return Object.freeze(
		parts.map((piece, i) => {
			if (!Array.isArray(piece) || piece.length !== 2) {
				throw new RangeError(`Rule '${path}.parts[${i}]' must be a [label, size] tuple`);
			}
			const [label, size] = piece;
			if (typeof label !== 'string' || label.length === 0) {
				throw new RangeError(`Rule '${path}' part label must be a non-empty string`);
			}
			return Object.freeze([label, cloneSize(size, `${path}.${label}`)] as const);
		})
	);
}

function cloneSize(size: Size, path: string): Size {
	if (isRef(size)) return freezeRef(size, path);
	parseSizeToken(size, path);
	return size;
}

function validateAxis(axis: unknown, path: string): void {
	if (axis !== 'x' && axis !== 'y') throw new RangeError(`Rule '${path}' axis must be 'x' or 'y'`);
}
