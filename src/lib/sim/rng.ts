export const defaults = {
	seed: 1
} as const;

const FNV_OFFSET = 0x811c9dc5;
const FNV_PRIME = 0x01000193;
const MAX_SEED = 0xffffffff;

function fnvMix(hash: number, value: number): number {
	return Math.imul(hash ^ (value & 0xff), FNV_PRIME) >>> 0;
}

function mixString(hash: number, text: string): number {
	let h = hash;
	for (let i = 0; i < text.length; i++) {
		h = fnvMix(h, text.charCodeAt(i));
	}
	return fnvMix(h, 0xff);
}

function avalanche(state: number): number {
	let t = (state + 0x6d2b79f5) | 0;
	t = Math.imul(t ^ (t >>> 15), t | 1);
	t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
	return (t ^ (t >>> 14)) >>> 0;
}

export function resolveSeed(seed?: number | 'random'): number {
	if (seed === undefined) return defaults.seed;
	if (seed === 'random') {
		const buf = new Uint32Array(1);
		crypto.getRandomValues(buf);
		return buf[0] ?? defaults.seed;
	}
	if (typeof seed !== 'number' || !Number.isInteger(seed) || seed < 0 || seed > MAX_SEED) {
		throw new RangeError(`seed must be an integer in [0, ${MAX_SEED}] or "random"`);
	}
	return seed >>> 0;
}

export function hashSeed(parentSeed: number, kind: string, key: string | number): number {
	let h = FNV_OFFSET;
	const s = parentSeed >>> 0;
	h = fnvMix(h, s);
	h = fnvMix(h, s >>> 8);
	h = fnvMix(h, s >>> 16);
	h = fnvMix(h, s >>> 24);
	h = mixString(h, kind);
	h = mixString(h, String(key));
	return avalanche(h);
}

export function rng(seed: number, key?: string | number): () => number {
	let state = key === undefined ? seed >>> 0 : hashSeed(seed, 'rng', key);
	return () => {
		state = (state + 0x6d2b79f5) | 0;
		let t = Math.imul(state ^ (state >>> 15), state | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 0x100000000;
	};
}
