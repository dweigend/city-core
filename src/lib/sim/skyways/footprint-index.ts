/** Uniform XZ buckets that narrow clearance and clash tests to nearby footprints. */

import type { Rect2 } from './clearance-geometry.ts';

/** Bucket edge in meters, close to the length of one deck segment plus its width. */
const bucketSize = 8;
/** Bucket coordinates are packed into one integer, so sites span up to ±8,000 km. */
const bucketOffset = 2 ** 20;
const bucketStride = 2 ** 21;

/** Append-only spatial index over world XZ bounds in meters. */
export class FootprintIndex<T> {
	private readonly buckets = new Map<number, T[]>();

	/** Returns an independent copy that later insertions cannot affect. */
	clone(): FootprintIndex<T> {
		const copy = new FootprintIndex<T>();
		for (const [key, items] of this.buckets) copy.buckets.set(key, items.slice());
		return copy;
	}

	/** Files `item` under every bucket touched by `bounds`. */
	insert(item: T, bounds: Rect2): void {
		for (const key of bucketKeys(bounds)) {
			const items = this.buckets.get(key);
			if (items) items.push(item);
			else this.buckets.set(key, [item]);
		}
	}

	/** Tests items near `bounds` until one matches. Large items may be tested more than once. */
	some(bounds: Rect2, matches: (item: T) => boolean): boolean {
		for (const key of bucketKeys(bounds)) {
			if (this.buckets.get(key)?.some(matches)) return true;
		}
		return false;
	}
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
