# Code template

Canonical layout and documentation style for TypeScript files in `city-core`.
Follow this template together with [docs/coding-standards.md](coding-standards.md).

## Reading order

Structure every source file from **public contract to implementation** so a
reader understands purpose, inputs, outputs, and defaults near the top:

| Order | Section | What belongs here |
| --- | --- | --- |
| 1 | Purpose | 1–2 line JSDoc file header (`/** ... */`) |
| 2 | Imports | Dependencies, grouped at the top |
| 3 | Inputs | Input and option types, with units and valid ranges on each field |
| 4 | Outputs | Result and serialized JSON types, documenting meaning and units |
| 5 | Defaults | Exported `defaults` (and eager module constants needed before use) |
| 6 | Public API | Exported functions or class (fields → constructor → getters → public methods) |
| 7 | Internals | Deferred validation schemas, `protected` hooks, private helpers |
| 8 | Registration | `defineKind(...)` at the bottom, if the module defines a `CityNode` subclass |

**Initialization rule:** Declare any runtime value before its first eager use
(such as static class fields or module-level TSL shader expressions). Deferred
references—validation schemas, kind names, and private helpers—stay below the
public API. Registration always stays last.

## 1. Functional module template

```ts
/** Converts rectangular lot dimensions and zoning limits into usable areas. */

import { validateNumber } from './value-validation.ts';

export type LotInput = {
	/** Frontage in meters, in [1, 10000]. */
	readonly width: number;
	/** Distance from front to back in meters, in [1, 10000]. */
	readonly depth: number;
};

export type LotMetrics = {
	/** Total ground area in square meters. */
	readonly area: number;
	/** Maximum building footprint in square meters under the coverage limit. */
	readonly buildableArea: number;
};

export const defaults = {
	coverageRatio: 0.65
} as const;

/**
 * Calculates total and buildable area for a rectangular lot.
 *
 * @param lot - Ground-level lot dimensions.
 * @param coverageRatio - Allowed footprint fraction, in [0.1, 1]. Defaults to `defaults.coverageRatio`.
 * @returns Computed finite lot areas in square meters.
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

const DIMENSION_RULE = { type: 'number', min: 1, max: 10000 } as const;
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
	readonly density: number;
};

export const defaults = {
	density: 0.5
} as const;

/** Simulation container that applies one development density target to its children. */
export class CityDistrict extends CityNode {
	private densityValue: number;

	/**
	 * Creates an empty district with validated initial inputs.
	 *
	 * @param options - Optional name and density. Omitted fields use defaults.
	 * @throws RangeError when `name` or `density` violates the contract.
	 */
	constructor(options: DistrictOptions = {}) {
		super(options, KIND);
		this.densityValue =
			options.density === undefined
				? defaults.density
				: validateNumber('density', options.density, DENSITY_RULE);
	}

	/** Target density independent of current parcel occupancy. */
	get density(): number {
		return this.densityValue;
	}

	/** Serializes user-set inputs including `density`. */
	override toJSON(): DistrictJSON {
		return { ...super.toJSON(), density: this.densityValue };
	}

	protected override valueSchema(): ValueSchema {
		return DISTRICT_SCHEMA;
	}

	protected override applyValue(key: string, value: unknown): void {
		switch (key) {
			case 'density':
				if (typeof value === 'number') this.densityValue = value;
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

## Layer-specific contracts and rules

- **One fact, one place:** State domain meaning, units, and valid ranges once on the Input/Output type fields. On getters, JSON fields, and `defaults`, add JSDoc only when it conveys extra contract information (such as `independent of current parcel occupancy`).
- **Public API JSDoc:** Document every file header, exported function, class, constructor, and public method with `/** ... */`. Omit `@returns` on `void` methods and constructors; omit JSDoc on overrides whose contract is unchanged from the base class. Use inline `//` comments only to explain *why*.
- **Safe construction:** Validate initial values directly in the constructor; never call overridable methods such as `setValues()` from a constructor.
- **Error and null contract:** Throw `RangeError` for invalid domain inputs (`sim/`). Use `Error` for environment, GPU, or runtime failures. Return `null` only for valid lookup misses (e.g. `cellAt`) or documented absent lifecycle states (e.g. `renderer.backend` before `init()` or after `dispose()`).
- **GPU modules (`src/lib/gpu/`):** Document parameter cadence (A8: structure rebuild vs. live uniform update), GPU resource ownership, and `dispose()` responsibilities.
- **Preview modules (`preview/`):** Document mount target, DOM/listener side effects, and the returned cleanup/dispose contract.
- **Non-TS files:** Use native comment syntax at the top of `.svelte` (`<!-- ... -->`), `.html` (`<!-- ... -->`), and `.css` (`/* ... */`) files.
