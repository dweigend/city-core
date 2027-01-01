/** Palette and materials of one Envelope with authored `surfaces`. Finish edits are uniforms (A8). */

import { attribute } from 'three/tsl';
import type { MeshStandardNodeMaterial } from 'three/webgpu';
import type { Palette } from '../sim/envelope/grammar-rules.ts';
import { MAX_FINISHES } from '../sim/envelope/surface-finish.ts';
import { MassFinish } from './envelope-mass-finish.ts';
import { createOpeningMaterial } from './envelope-opening.ts';
import { EnvelopePalette } from './envelope-palette.ts';
import { createPanelMaterial } from './envelope-view-geometry.ts';
import type { PartMaterials } from './envelope-view-parts.ts';
import type { ShadowReceiver } from './shadow-receiver.ts';

/** Lit materials of the discrete parts, without the shared line materials. */
export type PaletteMaterials = Omit<PartMaterials, 'glassEdge'>;

/** Builds the shadow-receiving part materials that read `palette`. The caller disposes them. */
export function createPaletteMaterials(
	palette: EnvelopePalette,
	receiver: ShadowReceiver
): PaletteMaterials {
	const uv = attribute('surfaceUV', 'vec2');
	const materials = {
		panel: createPanelMaterial(palette),
		glassPanel: createPanelMaterial(palette, true),
		relief: palette.createMaterial({ uv }),
		opening: createOpeningMaterial(palette),
		glassRelief: palette.createMaterial({ uv, translucent: true })
	};
	for (const material of Object.values(materials)) {
		material.receivedShadowPositionNode = receiver.sheetPositionNode();
	}
	return materials;
}

/** Lays one Envelope's `surfaces` over the renderer palette without touching other Envelopes. */
export class EnvelopeSurfaces {
	// Both maps can be full without sharing a token.
	readonly palette = new EnvelopePalette(MAX_FINISHES * 2);
	private readonly mass = new MassFinish();
	readonly materials: PaletteMaterials & { readonly mass: MeshStandardNodeMaterial };
	private base?: Palette;
	private surfaces?: Palette;

	/** Builds the materials once; `receiver` supplies their live shadow lookup. */
	constructor(receiver: ShadowReceiver) {
		const { material: mass } = this.mass;
		mass.receivedShadowPositionNode = receiver.sheetPositionNode();
		this.materials = { ...createPaletteMaterials(this.palette, receiver), mass };
	}

	/** Writes changed finishes; compares identities, so it may run every frame. */
	update(base: Palette, surfaces: Palette): void {
		if (base === this.base && surfaces === this.surfaces) return;
		this.palette.replace(base, surfaces);
		this.base = base;
		this.surfaces = surfaces;
		this.mass.write(surfaces);
	}

	/** Releases the materials; repeated calls are harmless. */
	dispose(): void {
		for (const material of Object.values(this.materials)) material.dispose();
	}
}
