/** Clones typed arrays and freezes nested objects so external writes cannot poison cached plans. */

type TypedView =
	| Float32Array
	| Float64Array
	| Int8Array
	| Uint8Array
	| Int16Array
	| Uint16Array
	| Int32Array
	| Uint32Array;

/** Returns a deep-frozen copy of `value` whose typed-array buffers are independent of the cache. */
export function isolateLayer<T>(value: T): T {
	return isolateValue(value, new WeakMap()) as T;
}

function isolateValue(value: unknown, seen: WeakMap<object, unknown>): unknown {
	if (typeof value !== 'object' || value === null) return value;
	if (ArrayBuffer.isView(value)) return (value as TypedView).slice();
	const prior = seen.get(value);
	if (prior !== undefined) return prior;
	if (value instanceof Map) return isolateMap(value, seen);
	if (Array.isArray(value)) return isolateArray(value, seen);
	return isolateRecord(value as Record<string, unknown>, seen);
}

function isolateArray(
	source: readonly unknown[],
	seen: WeakMap<object, unknown>
): readonly unknown[] {
	const copy: unknown[] = [];
	seen.set(source, copy);
	for (const entry of source) copy.push(isolateValue(entry, seen));
	return Object.freeze(copy);
}

function isolateRecord(
	source: Record<string, unknown>,
	seen: WeakMap<object, unknown>
): Record<string, unknown> {
	const copy: Record<string, unknown> = {};
	seen.set(source, copy);
	for (const [key, entry] of Object.entries(source)) copy[key] = isolateValue(entry, seen);
	return Object.freeze(copy);
}

function isolateMap(
	source: ReadonlyMap<unknown, unknown>,
	seen: WeakMap<object, unknown>
): Map<unknown, unknown> {
	const copy = new Map<unknown, unknown>();
	seen.set(source, copy);
	for (const [key, entry] of source) copy.set(key, isolateValue(entry, seen));
	Object.defineProperties(copy, {
		set: { value: rejectMutation },
		delete: { value: rejectMutation },
		clear: { value: rejectMutation }
	});
	return Object.freeze(copy);
}

function rejectMutation(): never {
	throw new TypeError('Flora plan maps are read-only');
}
