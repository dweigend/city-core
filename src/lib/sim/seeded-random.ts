/** FNV-1a derives seed keys and Mulberry32 generates deterministic random values. */

export const defaults = { seed: 1 } as const;

const HASH_START = 0x811c9dc5;
const HASH_MULTIPLIER = 0x01000193;
const GOLDEN_INCREMENT = 0x6d2b79f5;
const UINT32_RANGE = 0x100000000;
const MAX_SEED = UINT32_RANGE - 1;
const BYTE_MASK = 0xff;
// UTF-8 never emits 0xff, so adjacent key parts cannot share a byte boundary.
const STRING_SEPARATOR = 0xff;
const encoder = new TextEncoder();

/** Resolves an unsigned 32-bit seed, drawing from crypto once for 'random'. */
export function resolveSeed(seed?: unknown): number {
	if (seed === undefined) return defaults.seed;
	if (seed === 'random') {
		const buffer = new Uint32Array(1);
		crypto.getRandomValues(buffer);
		return buffer[0];
	}
	if (typeof seed !== 'number' || !Number.isInteger(seed) || seed < 0 || seed > MAX_SEED) {
		throw new RangeError(`seed must be an integer in [0, ${MAX_SEED}] or "random"`);
	}
	return seed >>> 0;
}

/** Derives a 32-bit child seed from a parent seed, kind and stable key. */
export function hashSeed(parentSeed: number, kind: string, key: string | number): number {
	let hash = mixUint32(HASH_START, parentSeed);
	hash = mixString(hash, kind);
	hash = mixString(hash, String(key));
	return mulberryStep((hash + GOLDEN_INCREMENT) | 0);
}

/** Creates a repeatable stream of samples in [0, 1), optionally scoped to a key. */
export function rng(seed: number, key?: string | number): () => number {
	let state = key === undefined ? seed >>> 0 : hashSeed(seed, 'rng', key);
	return () => {
		state = (state + GOLDEN_INCREMENT) | 0;
		return mulberryStep(state) / UINT32_RANGE;
	};
}

function mixByte(hash: number, value: number): number {
	return Math.imul(hash ^ (value & BYTE_MASK), HASH_MULTIPLIER) >>> 0;
}

function mixUint32(hash: number, value: number): number {
	let mixed = mixByte(hash, value);
	mixed = mixByte(mixed, value >>> 8);
	mixed = mixByte(mixed, value >>> 16);
	return mixByte(mixed, value >>> 24);
}

function mixString(hash: number, text: string): number {
	let mixed = hash;
	for (const byte of encoder.encode(text)) mixed = mixByte(mixed, byte);
	return mixByte(mixed, STRING_SEPARATOR);
}

function mulberryStep(state: number): number {
	let mixed = Math.imul(state ^ (state >>> 15), state | 1);
	mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
	return (mixed ^ (mixed >>> 14)) >>> 0;
}
