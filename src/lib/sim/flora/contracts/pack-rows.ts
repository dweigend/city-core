/** Packs plan records into flat rows for GPU upload and simulation. */

/** Writes one row of at most `stride` floats per record; missing floats stay zero. */
export function packRows<Item>(
	items: readonly Item[],
	stride: number,
	rowOf: (item: Item) => readonly number[]
): Float32Array {
	const packed = new Float32Array(items.length * stride);
	items.forEach((item, i) => {
		packed.set(rowOf(item), i * stride);
	});
	return packed;
}
