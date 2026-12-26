/** Combines tier statistics and both indexed streams without changing their order. */

import type { FacadeMesh, FacadeMeshBuffers } from '../../facade/facade-types.ts';

/** Concatenates the tiers in authored order, offsetting indices per stream. */
export function mergeMeshes(parts: readonly FacadeMesh[]): FacadeMesh {
	const total = (key: keyof FacadeMesh['stats']) =>
		parts.reduce((sum, { stats }) => sum + stats[key], 0);
	return {
		opaque: mergeStreams(parts.map(({ opaque }) => opaque)),
		glass: mergeStreams(parts.map(({ glass }) => glass)),
		stats: {
			walls: total('walls'),
			bays: total('bays'),
			floors: total('floors'),
			openings: total('openings'),
			vertices: total('vertices'),
			triangles: total('triangles')
		}
	};
}

function mergeStreams(streams: readonly FacadeMeshBuffers[]): FacadeMeshBuffers {
	const vertexCount = streams.reduce((sum, stream) => sum + stream.vertexCount, 0);
	const triangleCount = streams.reduce((sum, stream) => sum + stream.triangleCount, 0);
	const merged = {
		positions: new Float32Array(vertexCount * 3),
		normals: new Float32Array(vertexCount * 3),
		uvs: new Float32Array(vertexCount * 2),
		matMeta: new Float32Array(vertexCount * 4),
		indices: new Uint32Array(triangleCount * 3)
	};
	let start = 0;
	let face = 0;
	for (const { positions, normals, uvs, matMeta, indices, ...counts } of streams) {
		merged.positions.set(positions, start * 3);
		merged.normals.set(normals, start * 3);
		merged.uvs.set(uvs, start * 2);
		merged.matMeta.set(matMeta, start * 4);
		const first = start;
		merged.indices.set(
			indices.map((index) => first + index),
			face
		);
		start += counts.vertexCount;
		face += counts.triangleCount * 3;
	}
	return { ...merged, vertexCount, triangleCount };
}
