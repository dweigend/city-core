/** Remembers the last results of costly, repeatable solves, for example across the LODs of a wall. */

/** Values by key, oldest first. */
export type RecentValues<Value> = Map<string, Value>;

/** Entries kept per store. */
const CAPACITY = 64;

/** Returns the remembered value of a key or creates it, dropping the oldest one when full. */
export function recall<Value>(store: RecentValues<Value>, key: string, create: () => Value): Value {
	const known = store.get(key);
	if (known !== undefined) return known;
	const value = create();
	if (store.size >= CAPACITY) {
		const [oldest] = store.keys();
		store.delete(oldest);
	}
	store.set(key, value);
	return value;
}
