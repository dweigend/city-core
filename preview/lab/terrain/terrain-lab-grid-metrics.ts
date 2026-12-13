/** Reports the size and derivation time of one root grid's current mesh in a lil-gui folder. */

import type { GUI } from 'three/addons/libs/lil-gui.module.min.js';
import type { Grid, GridMesh, Terrain } from '#lib';
import { frameTimeDecimals } from '../../viewport-template.ts';

export interface GridMetrics {
	/** Adds disabled Cells, Edges and Adapt (ms) readouts for a root grid to the folder. */
	show(folder: GUI, grid: Grid): void;
	/** Measures a replaced mesh. Call every frame before rendering, so the renderer reuses it. */
	update(): void;
}

/**
 * Follows the grid by mesh identity instead of change events, so a hidden grid, an adapt edit
 * and a migrating river all report alike. Idle until `show`. The readouts go with their GUI.
 */
export function watchGridMetrics(terrain: Terrain): GridMetrics {
	const readout = { cells: 0, edges: 0, adaptMs: 0 };
	let watched: Grid | undefined;
	let measured: GridMesh | undefined;
	return {
		show(folder, grid) {
			watched = grid;
			folder.add(readout, 'cells').name('Cells').disable().listen();
			folder.add(readout, 'edges').name('Edges').disable().listen();
			const adapt = folder.add(readout, 'adaptMs').name('Adapt (ms)');
			adapt.decimals(frameTimeDecimals).disable().listen();
		},
		update() {
			if (!watched) return;
			// The terrain rebuilds its surface lazily. Keep that out of the grid's time.
			terrain.currentSurface();
			const start = performance.now();
			const mesh = watched.mesh;
			if (mesh === measured) return;
			measured = mesh;
			// First read of a new mesh: adaptation, plus the district compile after a reseed.
			readout.adaptMs = performance.now() - start;
			readout.cells = mesh.cellKeys.length;
			readout.edges = countEdges(mesh);
		}
	};
}

/** Counts a twin pair once at its higher half-edge and an open edge at its only one. */
function countEdges(mesh: GridMesh): number {
	let count = 0;
	mesh.twin.forEach((twin, side) => {
		if (twin < side) count++;
	});
	return count;
}
