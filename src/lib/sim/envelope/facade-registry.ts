/** Registry of mesh grammars, so an Envelope checks facade inputs without importing one (A1). */

/** What the Envelope layer knows about a registered mesh grammar. */
export interface FacadeContract {
	/** Throws `RangeError` for unknown keys or invalid values of a partial parameter set. */
	validate(params: unknown): void;
	/** Keys of `Envelope.surfaces` that the grammar reads; empty when it ignores them. */
	readonly surfaceRoles: readonly string[];
}

const facades = new Map<string, FacadeContract>();

/** Registers a mesh grammar under the name that `Envelope.facade` stores. */
export function defineFacadeGrammar(name: string, contract: FacadeContract): void {
	facades.set(name, contract);
}

/**
 * Looks up a mesh grammar.
 *
 * @throws RangeError when `name` is not registered.
 */
export function facadeContract(name: unknown): FacadeContract {
	const contract = typeof name === 'string' ? facades.get(name) : undefined;
	if (contract) return contract;
	const known = [...facades.keys()].join(', ');
	throw new RangeError(`Unknown Envelope facade '${String(name)}'; expected one of: ${known}`);
}
