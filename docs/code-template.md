# Code template

Canonical layout and documentation style for TypeScript files in `city-core`.
Follow this template together with [docs/coding-standards.md](coding-standards.md).

## Reading order

Every source file flows from **contract to implementation**, so a reader
understands purpose, inputs, outputs, and defaults in the first ~20 lines:

| Order | Section | What belongs here |
| --- | --- | --- |
| 1 | Purpose | 1–2 line JSDoc file header (`/** ... */`) |
| 2 | Imports | Dependencies, grouped at the top |
| 3 | Inputs | Input and option types, with units and ranges on each field |
| 4 | Outputs | Result and serialized JSON types, with units and meaning |
| 5 | Defaults | Exported `defaults` (and short domain constants if needed to understand the contract) |
| 6 | Public API | Exported functions or class (fields → constructor → getters → public methods) |
| 7 | Internals | Internal validation rules/schemas, `protected` hooks, private helpers |
| 8 | Registration | `defineKind(...)` at the bottom, if the module defines a `CityNode` subclass |

## 1. Functional module template

```ts
/** Converts rectangular lot dimensions and zoning limits into usable areas. */

import { validateNumber } from './value-validation.ts';

export type LotInput = {
	/** Frontage in meters, at least 1. */
	readonly width: number;
	/** Distance from front to back in meters, at least 1. */
	readonly depth: number;
};

export type LotMetrics = {
	/** Total ground area in square meters. */
	readonly area: number;
	/** Maximum building footprint in square meters under the coverage limit. */
	readonly buildableArea: number;
};

export const defaults = {
	/** Default fraction of lot area that buildings may cover, in [0.1, 1]. */
	coverageRatio: 0.65
} as const;

/**
 * Calculates total and buildable area for a rectangular lot.
 *
 * @param lot - Ground-level lot dimensions.
 * @param coverageRatio - Allowed building footprint fraction, in [0.1, 1].
 * @returns Computed lot areas in square meters.
 * @throws RangeError when any dimension or ratio is non-finite or out of range.
 */
export function calculateLotMetrics(
	lot: LotInput,
	coverageRatio: number = defaults.coverageRatio
): LotMetrics {
	const width = validateNumber('width', lot.width, DIMENSION_RULE);
	const depth = validateNumber('depth', lot.depth, DIMENSION_RULE);
	const ratio = validateNumber('coverageRatio', coverageRatio, COVERAGE_RULE);

	const area = width * depth;
	return { area, buildableArea: area * ratio };
}

const DIMENSION_RULE = { type: 'number', min: 1 } as const;
const COVERAGE_RULE = { type: 'number', min: 0.1, max: 1 } as const;
```

## 2. Class module template

```ts
/** Stores the target building density shared by a district's parcels. */

import { CityNode, type CityNodeJSON, type CityNodeOptions, defineKind } from './city-node.ts';
import { type ValueSchema, validateNumber } from './value-validation.ts';

export type DistrictOptions = CityNodeOptions & {
	/** Target fraction of developed land, in [0, 1]. */
	readonly density?: number;
};

export type DistrictJSON = CityNodeJSON & {
	/** Persisted target density, in [0, 1]. */
	readonly density: number;
};

export const defaults = {
	/** Default target building density, in [0, 1]. */
	density: 0.5
} as const;

/** Groups parcels under a shared building density target. */
export class CityDistrict extends CityNode {
	private densityValue: number = defaults.density;

	/**
	 * Creates a district with validated initial values.
	 *
	 * @param options - Optional name and target density. Omitted fields use defaults.
	 * @throws RangeError when `name` or `density` violates the schema.
	 */
	constructor(options: DistrictOptions = {}) {
		super(options, KIND);
		if (options.density !== undefined) this.setValues({ density: options.density });
	}

	/** Target density in [0, 1], independent of current occupancy. */
	get density(): number {
		return this.densityValue;
	}

	/** Serializes user-set inputs including the district's target density. */
	override toJSON(): DistrictJSON {
		return { ...super.toJSON(), density: this.densityValue };
	}

	protected override valueSchema(): ValueSchema {
		return DISTRICT_SCHEMA;
	}

	protected override applyValue(key: string, value: unknown): void {
		switch (key) {
			case 'density':
				this.densityValue = validateNumber('density', value, DENSITY_RULE);
				return;
			default:
				super.applyValue(key, value);
		}
	}
}

const KIND = 'CityDistrict';
const DENSITY_RULE = { type: 'number', min: 0, max: 1 } as const;
const DISTRICT_SCHEMA: ValueSchema = {
	name: { type: 'string' },
	density: DENSITY_RULE
};

function fromDistrictJSON(json: CityNodeJSON): CityDistrict {
	const rawDensity = 'density' in json ? json.density : undefined;
	const density = validateNumber('density', rawDensity, DENSITY_RULE);
	return new CityDistrict({ name: json.name, density });
}

defineKind(KIND, fromDistrictJSON);
```

## Documentation and contract rules

- **One fact, one place:** Put units and valid ranges on the Input/Output type fields at the top of the file. In function JSDoc, `@param` explains primitive parameters or roles without re-listing every field of an options object.
- **Public API JSDoc:** Document every file header, exported function, class, constructor, public getter, and public method with `/** ... */`. Add `@returns` when units, guarantees, or nullable outcomes matter; add `@throws` for expected validation errors.
- **No comment walls:** Skip JSDoc on obvious `void` returns, simple overrides, and self-explanatory private helpers. Use inline `//` comments only to explain *why* a non-obvious invariant or trade-off exists.
- **Error contract:** Throw `RangeError` fail-fast for invalid inputs. Return `null` only for valid lookup queries that legitimately match nothing (for example `cellAt(x, z)` outside the grid).
- **Non-TS files:** Use native comment syntax at the top of `.svelte` (`<!-- ... -->`), `.html` (`<!-- ... -->`), and `.css` (`/* ... */`) files.
