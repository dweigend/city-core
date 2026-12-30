/** Keeps the latest result of a planning stage while its inputs stay the same (A3). */

/**
 * Wraps a pure function so that equal arguments return the identical previous result.
 *
 * @param build - Pure function to wrap.
 * @param keysOf - Values that identify the arguments. Defaults to the arguments themselves.
 */
export function remember<Inputs extends readonly unknown[], Result>(
	build: (...inputs: Inputs) => Result,
	keysOf: (...inputs: Inputs) => readonly unknown[] = (...inputs) => inputs
): (...inputs: Inputs) => Result {
	let latest: { readonly keys: readonly unknown[]; readonly result: Result } | undefined;
	return (...inputs) => {
		const keys = keysOf(...inputs);
		const previous = latest?.keys;
		const isSame =
			previous?.length === keys.length && keys.every((key, i) => Object.is(key, previous[i]));
		if (latest && isSame) return latest.result;
		const result = build(...inputs);
		latest = { keys, result };
		return result;
	};
}
