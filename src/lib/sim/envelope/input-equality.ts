/** Compares validated Envelope inputs, so an edit without a new value changes nothing. */

/** Returns `current` when `next` holds equal plain data in any key order, and `next` otherwise. */
export function keepEqual<Value extends object>(current: Value, next: Value): Value {
	return isEqualData(current, next) ? current : next;
}

function isEqualData(a: unknown, b: unknown): boolean {
	if (a === b) return true;
	if (typeof a !== 'object' || typeof b !== 'object' || !a || !b) return false;
	const entries = Object.entries(a);
	return (
		entries.length === Object.keys(b).length &&
		entries.every(
			([key, value]) => Object.hasOwn(b, key) && isEqualData(value, Reflect.get(b, key))
		)
	);
}
