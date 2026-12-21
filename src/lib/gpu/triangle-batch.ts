/**
 * Packs ordered triangle records into one draw and rewrites only changed vertex ranges.
 *
 * B1 note: THREE.BatchedMesh uses a single material and does not preserve arbitrary painter's
 * draw order across multi-material record groups required by destination-alpha mask clipping.
 */

import { BufferAttribute, BufferGeometry, Color } from 'three/webgpu';

/** Non-indexed XYZ vertices with one packed linear RGBA8 value per vertex. */
export interface Triangles {
	readonly positions: number[];
	readonly paint: number[];
	/** Optional per-vertex extrusion attributes for block solids only. */
	readonly extrusion?: number[];
	/** Optional per-vertex vec4 metadata (grade, layer, load slot, shade) for skyways. */
	readonly meta?: number[];
}

interface Slot {
	readonly first: number;
	readonly capacity: number;
}

/** Keep a few restored buildings or cutouts out of the full reallocation path. */
const spareVertices = 3 * 512;

/** A8 static geometry with a small growth reserve for order-independent trailing records. */
export class TriangleBatch {
	readonly geometry = new BufferGeometry();
	private readonly positions: BufferAttribute;
	private readonly paint: BufferAttribute;
	private readonly extrusion?: BufferAttribute;
	private readonly meta?: BufferAttribute;
	private readonly slots: Slot[] = [];
	private used = 0;
	private disposed = false;

	/** Allocates contiguous ranges in painting order. The owner calls dispose on replacement. */
	constructor(
		records: readonly Triangles[],
		private readonly movableFrom = 0
	) {
		for (const { paint } of records) {
			this.slots.push({ first: this.used, capacity: paint.length });
			this.used += paint.length;
		}
		const vertices = this.used + spareVertices;
		this.geometry.setDrawRange(0, this.used);
		this.positions = new BufferAttribute(new Float32Array(3 * vertices), 3);
		this.paint = new BufferAttribute(new Uint8Array(4 * vertices), 4, true);
		this.geometry.setAttribute('position', this.positions);
		this.geometry.setAttribute('paint', this.paint);
		if (records.some((record) => record.extrusion)) {
			this.extrusion = new BufferAttribute(new Float32Array(3 * vertices), 3);
			this.geometry.setAttribute('extrusion', this.extrusion);
		}
		if (records.some((record) => record.meta)) {
			this.meta = new BufferAttribute(new Float32Array(4 * vertices), 4);
			this.geometry.setAttribute('skywayData', this.meta);
		}
		records.forEach((record, index) => {
			this.write(record, this.slots[index]);
		});
	}

	/** Starts a second material at a record boundary for destination-alpha clipping. */
	split(index: number): void {
		const count = this.positions.count;
		const first = this.slots[index]?.first ?? count;
		this.geometry.addGroup(0, first, 0);
		this.geometry.addGroup(first, count - first, 1);
	}

	/** Redistributes solid faces and final erasures only. Earlier mask layers must stay in order. */
	update(records: readonly Triangles[], indices: readonly number[]): boolean {
		const larger = indices.filter(
			(index) => records[index].paint.length > this.slots[index].capacity
		);
		if (larger.some((index) => index < this.movableFrom)) return false;
		const growth = larger.reduce((sum, index) => sum + records[index].paint.length, 0);
		if (this.used + growth > this.positions.count) return false;
		for (const index of larger) this.move(index, records[index].paint.length);
		for (const index of indices) {
			const slot = this.slots[index];
			if (!slot.capacity) continue;
			this.write(records[index], slot);
			this.mark(this.positions, slot);
			this.mark(this.paint, slot);
			if (this.extrusion) this.mark(this.extrusion, slot);
			if (this.meta) this.mark(this.meta, slot);
		}
		this.geometry.boundingBox = this.geometry.boundingSphere = null;
		return true;
	}

	/** Releases all attached attributes once. */
	dispose(): void {
		if (this.disposed) return;
		this.disposed = true;
		this.geometry.dispose();
	}

	private move(index: number, capacity: number): void {
		const old = this.slots[index];
		if (old.capacity) {
			this.positions.array.fill(0, old.first * 3, (old.first + old.capacity) * 3);
			this.mark(this.positions, old);
		}
		this.slots[index] = { first: this.used, capacity };
		this.used += capacity;
		this.geometry.setDrawRange(0, this.used);
	}

	private write(record: Triangles, { first, capacity }: Slot): void {
		const start = first * 3;
		const end = (first + capacity) * 3;
		this.positions.array.set(record.positions, start);
		// Collapsed triangles hide an old, longer record without shifting any later slots.
		this.positions.array.fill(0, start + record.positions.length, end);
		const colors = new Uint32Array(this.paint.array.buffer, first * 4, capacity);
		colors.set(record.paint);
		if (record.extrusion) this.extrusion?.array.set(record.extrusion, start);
		if (record.meta) this.meta?.array.set(record.meta, first * 4);
	}

	private mark(buffer: BufferAttribute, { first, capacity }: Slot): void {
		buffer.addUpdateRange(first * buffer.itemSize, capacity * buffer.itemSize);
		buffer.needsUpdate = true;
	}
}

/** Packs sRGB paint as linear RGBA8 for a solid face. */
export function pigment(hex: number): number {
	const color = new Color(hex);
	const red = Math.round(color.r * 255);
	const green = Math.round(color.g * 255);
	const blue = Math.round(color.b * 255);
	return red | (green << 8) | (blue << 16) | 0xff000000;
}
