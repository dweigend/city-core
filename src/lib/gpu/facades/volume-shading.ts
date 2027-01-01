/** Bare volumes as `EnvelopeSet` prototypes: one closed stream at every distance and its shading. */

import type { Envelope } from '../../sim/envelope/envelope.ts';
import type { Palette } from '../../sim/envelope/grammar-rules.ts';
import type { FacadeMesh, FacadeMeshBuffers } from '../../sim/grammars/index.ts';
import { MassFinish } from '../envelope-mass-finish.ts';
import { buildVolumeGeometry } from '../envelope-mass-geometry.ts';
import type { EnvelopeOverrides } from './facade-overrides.ts';
import type { FacadeShading, FacadeShadingContext } from './facade-shading.ts';

/** Wall and roof finish of one prototype: `surfaces` first, then the renderer palette (A8). */
export class VolumeShading implements FacadeShading {
	private readonly finish = new MassFinish(true);
	readonly opaque = this.finish.material;
	readonly glass = this.opaque;
	private surfaces: Palette = {};
	private written?: { readonly palette: Palette; readonly surfaces: Palette };

	/** Builds the instanced material; `context` supplies its live shadow lookup. */
	constructor(context?: FacadeShadingContext) {
		this.opaque.receivedShadowPositionNode = context?.shadowReceiver.positionNode() ?? null;
	}

	/** A bare volume has no grammar parameters. */
	setValues(): void {}

	/** Retains the authored finishes for the next `track()`. */
	setSurfaces(surfaces: Palette): void {
		this.surfaces = surfaces;
	}

	/** Writes changed finishes; compares identities, so it may run every frame. */
	track(_overrides: Readonly<EnvelopeOverrides>, palette: Palette = {}): void {
		const { surfaces, written } = this;
		if (written?.palette === palette && written.surfaces === surfaces) return;
		this.finish.write({ ...palette, ...surfaces });
		this.written = { palette, surfaces };
	}

	/** Releases the material; repeated calls are harmless. */
	dispose(): void {
		this.finish.dispose();
	}
}

/** Meshes the closed volume of an Envelope in the stream format of a facade grammar. */
export function buildVolumeMesh({ volume, datum, floorHeight }: Envelope): FacadeMesh {
	const geometry = buildVolumeGeometry(volume, 0, datum, floorHeight, false);
	const { position, normal } = geometry.attributes;
	const opaque = createStream(Float32Array.from(position.array), Float32Array.from(normal.array));
	const { vertexCount: vertices, triangleCount: triangles } = opaque;
	const stats = { walls: 0, bays: 0, floors: 0, openings: 0, vertices, triangles };
	return { opaque, glass: createStream(new Float32Array(), new Float32Array()), stats };
}

/** Indexes unshared triangle corners. The material derives its pattern from the position. */
function createStream(positions: Float32Array, normals: Float32Array): FacadeMeshBuffers {
	const vertexCount = positions.length / 3;
	return {
		positions,
		normals,
		uvs: new Float32Array(vertexCount * 2),
		matMeta: new Float32Array(vertexCount * 4),
		indices: Uint32Array.from({ length: vertexCount }, (_, i) => i),
		vertexCount,
		triangleCount: vertexCount / 3
	};
}
