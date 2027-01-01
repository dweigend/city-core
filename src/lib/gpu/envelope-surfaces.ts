/** Palette and materials of one Envelope with authored `surfaces`. Finish edits are uniforms (A8). */

import * as tsl from 'three/tsl';
import { Color, type MeshStandardNodeMaterial, type UniformNode } from 'three/webgpu';
import type { Palette } from '../sim/envelope/grammar-rules.ts';
import { MAX_FINISHES } from '../sim/envelope/surface-finish.ts';
import { createOpeningMaterial } from './envelope-opening.ts';
import { EnvelopePalette } from './envelope-palette.ts';
import { createPanelMaterial } from './envelope-view-geometry.ts';
import type { PartMaterials } from './envelope-view-parts.ts';
import type { ShadowReceiver } from './shadow-receiver.ts';

const { attribute, float, normalGeometry, positionGeometry, select, uniform, vec2, vec3 } = tsl;

/** Color of the closed volume behind the facade parts. */
export const MASS_COLOR = 0xd8cfc4;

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
	private readonly uWallSlot = uniform(0);
	private readonly uRoofSlot = uniform(0);
	readonly materials: PaletteMaterials & { readonly mass: MeshStandardNodeMaterial };
	private base?: Palette;
	private surfaces?: Palette;

	/** Builds the materials once; `receiver` supplies their live shadow lookup. */
	constructor(receiver: ShadowReceiver) {
		const mass = createMassMaterial(this.palette, this.uWallSlot, this.uRoofSlot);
		mass.receivedShadowPositionNode = receiver.sheetPositionNode();
		this.materials = { ...createPaletteMaterials(this.palette, receiver), mass };
	}

	/** Writes changed finishes; compares identities, so it may run every frame. */
	update(base: Palette, surfaces: Palette): void {
		if (base === this.base && surfaces === this.surfaces) return;
		this.palette.replace(base, surfaces);
		this.base = base;
		this.surfaces = surfaces;
		const slot = (label: string) =>
			Object.hasOwn(surfaces, label) ? this.palette.slotFor(label) : 0;
		this.uWallSlot.value = slot('Wall');
		this.uRoofSlot.value = slot('Roof') || slot('Wall');
	}

	/** Releases the materials; repeated calls are harmless. */
	dispose(): void {
		for (const material of Object.values(this.materials)) material.dispose();
	}
}

/** Shades the top cap as `Roof` and every other face as `Wall`, always solid. */
function createMassMaterial(
	palette: EnvelopePalette,
	wallSlot: UniformNode<'float', number>,
	roofSlot: UniformNode<'float', number>
): MeshStandardNodeMaterial {
	const { x, y, z } = positionGeometry;
	const isCap = normalGeometry.y.abs().greaterThan(0.999);
	const material = palette.createMaterial({
		slot: select(normalGeometry.y.greaterThan(0.999), roofSlot, wallSlot),
		fallback: vec3(...new Color(MASS_COLOR).toArray()),
		shade: float(1),
		uv: select(isCap, vec2(x, z), vec2(x.add(z), y))
	});
	material.opacityNode = null;
	material.alphaTest = 0;
	material.flatShading = true;
	return material;
}
