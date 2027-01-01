/** Validates and saves how the horizontal ends of an `Envelope` meet stacked neighbors. */

/** `'open'` is a free roof or foot, `'joint'` a flush contact with another Envelope. */
export type SeamRole = 'open' | 'joint';

/** Authored roles of both horizontal ends. Facade grammars build nothing beyond a joint. */
export interface EnvelopeSeamOptions {
	/** Role of the top at `volume.topY` (default `'open'`). */
	readonly capRole?: SeamRole;
	/** Role of the foot at `volume.bottomY` (default `'open'`). */
	readonly baseRole?: SeamRole;
}

/** Resolved seam roles. */
export type EnvelopeSeams = Required<EnvelopeSeamOptions>;

const OPEN: EnvelopeSeams = Object.freeze({ capRole: 'open', baseRole: 'open' });

/**
 * Validates both roles. Absent roles keep `current`.
 *
 * @throws RangeError for any other role.
 */
export function readSeams(
	{ capRole, baseRole }: EnvelopeSeamOptions,
	current: EnvelopeSeams = OPEN
): EnvelopeSeams {
	return {
		capRole: readRole('capRole', capRole, current.capRole),
		baseRole: readRole('baseRole', baseRole, current.baseRole)
	};
}

/** Returns the joints only (A3). */
export function serializeSeams({ capRole, baseRole }: EnvelopeSeams): EnvelopeSeamOptions {
	return {
		...(capRole !== 'open' && { capRole }),
		...(baseRole !== 'open' && { baseRole })
	};
}

function readRole(field: string, role: unknown, current: SeamRole): SeamRole {
	if (role === undefined) return current;
	if (role === 'open' || role === 'joint') return role;
	throw new RangeError(`Envelope ${field} must be 'open' or 'joint', got ${String(role)}`);
}
