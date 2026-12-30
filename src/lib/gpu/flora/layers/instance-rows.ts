/**
 * Read-only `vec4` rows per instance: a storage buffer on WebGPU, an `RGBA32F` texture on WebGL2.
 * Materials keep their nodes, while a structural edit only exchanges the buffer behind them.
 */

import { ivec2, storage, texture, uint } from 'three/tsl';
import {
	DataTexture,
	FloatType,
	type Node,
	RGBAFormat,
	StorageBufferAttribute,
	type StorageBufferNode
} from 'three/webgpu';

/** Texture size that every WebGL2 device supports. The same limit applies to storage buffers. */
const LINE_TEXELS = 1024;
const MAX_LINES = 4096;

/** Buffer that shaders index by instance and row. */
interface RowStore {
	readonly data: Float32Array<ArrayBuffer>;
	read(texel: Node<'uint'>): Node<'vec4'>;
	/** Exchanges the buffer for one with the given number of texels, all zero. */
	resize(texels: number): void;
	upload(): void;
	dispose(): void;
}

/** Growing instance store with a fixed number of rows per instance. */
export class InstanceRows {
	/** Most instances that fit on every backend. */
	readonly capacity: number;
	private readonly store: RowStore;

	/** Creates a store for one instance. */
	constructor(
		private readonly rows: number,
		isWebGpu: boolean
	) {
		this.capacity = Math.floor((LINE_TEXELS * MAX_LINES) / rows);
		this.store = isWebGpu ? new StorageRows(rows) : new TextureRows(rows);
	}

	/** Backing array for simulations that write in place. Call `upload` after a change. */
	get data(): Float32Array<ArrayBuffer> {
		return this.store.data;
	}

	/** Copies the rows of the first `count` instances and schedules their upload. */
	replace(count: number, source?: Float32Array): void {
		if (count > this.capacity) {
			throw new RangeError(`InstanceRows holds ${this.capacity} instances, got ${count}`);
		}
		this.store.resize(Math.max(1, count) * this.rows);
		if (source) this.store.data.set(source.subarray(0, count * this.rows * 4));
		this.store.upload();
	}

	/** Schedules one upload after a change to `data`. */
	upload(): void {
		this.store.upload();
	}

	/** Reads one row of an instance in a shader. */
	read(instance: Node<'uint'>, row: number | Node<'uint'> = 0): Node<'vec4'> {
		return this.store.read(instance.mul(this.rows).add(row));
	}

	/** Writable view of the same buffer for compute passes. Only WebGPU has one. */
	writable(): StorageBufferNode<'vec4'> {
		if (this.store instanceof StorageRows) return this.store.writable;
		throw new Error('Compute passes need the WebGPU backend');
	}

	/** Releases the buffer. Repeated calls are harmless. */
	dispose(): void {
		this.store.dispose();
	}
}

class StorageRows implements RowStore {
	readonly writable: StorageBufferNode<'vec4'>;
	private attribute: StorageBufferAttribute;
	private readonly readable: StorageBufferNode<'vec4'>;

	constructor(texels: number) {
		this.attribute = new StorageBufferAttribute(new Float32Array(texels * 4), 4);
		this.writable = storage(this.attribute, 'vec4', texels);
		this.readable = storage(this.attribute, 'vec4', texels).toReadOnly();
	}

	get data(): Float32Array<ArrayBuffer> {
		return this.attribute.array as Float32Array<ArrayBuffer>;
	}

	read(texel: Node<'uint'>): Node<'vec4'> {
		return this.readable.element(texel);
	}

	resize(texels: number): void {
		if (this.attribute.count === texels) return;
		this.attribute.dispose();
		this.attribute = new StorageBufferAttribute(new Float32Array(texels * 4), 4);
		this.writable.value = this.attribute;
		this.readable.value = this.attribute;
	}

	upload(): void {
		this.attribute.needsUpdate = true;
	}

	dispose(): void {
		this.attribute.dispose();
	}
}

class TextureRows implements RowStore {
	private image: DataTexture;
	private readonly source;

	constructor(texels: number) {
		this.image = createImage(texels);
		this.source = texture(this.image);
	}

	get data(): Float32Array<ArrayBuffer> {
		return this.image.image.data as Float32Array<ArrayBuffer>;
	}

	read(texel: Node<'uint'>): Node<'vec4'> {
		const line = texel.div(uint(LINE_TEXELS));
		return this.source.load(ivec2(texel.mod(uint(LINE_TEXELS)).toInt(), line.toInt()));
	}

	resize(texels: number): void {
		if (this.image.image.height === linesFor(texels)) return;
		this.image.dispose();
		this.image = createImage(texels);
		this.source.value = this.image;
	}

	upload(): void {
		this.image.needsUpdate = true;
	}

	dispose(): void {
		this.image.dispose();
	}
}

function createImage(texels: number): DataTexture {
	const lines = linesFor(texels);
	const data = new Float32Array(LINE_TEXELS * lines * 4);
	return new DataTexture(data, LINE_TEXELS, lines, RGBAFormat, FloatType);
}

function linesFor(texels: number): number {
	return Math.ceil(texels / LINE_TEXELS);
}
