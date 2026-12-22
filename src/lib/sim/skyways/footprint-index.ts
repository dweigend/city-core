/** Uniform XZ buckets that narrow clearance and clash tests to nearby footprints. */

import type { Rect2 } from './clearance-geometry.ts';

/** Bucket edge in meters, close to the length of one deck segment plus its width. */
const bucketSize = 8;
/** Bucket coordinates are packed into one integer, so sites span up to ±8,000 km. */
const bucketOffset = 2 ** 20;
const bucketStride = 2 ** 21;
/** Bounds over more buckets than this, about 256 × 256 m, are compared one by one. */
const maxBuckets = 1024;

/** Append-only spatial index over world XZ bounds in meters. */
export class FootprintIndex<T> {
	private readonly buckets = new Map<number, T[]>();
	private items: T[] = [];
	private oversized: T[] = [];

	/** Returns an independent copy that later insertions cannot affect. */
	clone(): FootprintIndex<T> {
		const copy = new FootprintIndex<T>();
		copy.items = this.items.slice();
		copy.oversized = this.oversized.slice();
		for (const [key, items] of this.buckets) copy.buckets.set(key, items.slice());
		return copy;
	}

	/** Files `item` under every bucket touched by `bounds`, or apart when there are too many. */
	insert(item: T, bounds: Rect2): void {
		this.items.push(item);
		if (bucketCount(bounds) > maxBuckets) {
			this.oversized.push(item);
			return;
		}
		for (const key of bucketKeys(bounds)) {
			const items = this.buckets.get(key);
			if (items) items.push(item);
			else this.buckets.set(key, [item]);
		}
	}

	/** Tests items near `bounds` until one matches. Large items may be tested more than once. */
	some(bounds: Rect2, matches: (item: T) => boolean): boolean {
		if (bucketCount(bounds) > maxBuckets) return this.items.some(matches);
		if (this.oversized.some(matches)) return true;
		for (const key of bucketKeys(bounds)) {
			if (this.buckets.get(key)?.some(matches)) return true;
		}
		return false;
	}
}

function bucketCount({ minX, maxX, minZ, maxZ }: Rect2): number {
	return ((maxX - minX) / bucketSize + 1) * ((maxZ - minZ) / bucketSize + 1);
}

function* bucketKeys({ minX, maxX, minZ, maxZ }: Rect2): Generator<number> {
	const lastX = Math.floor(maxX / bucketSize);
	const lastZ = Math.floor(maxZ / bucketSize);
	for (let x = Math.floor(minX / bucketSize); x <= lastX; x++) {
		for (let z = Math.floor(minZ / bucketSize); z <= lastZ; z++) {
			yield (x + bucketOffset) * bucketStride + z + bucketOffset;
		}
	}
}
