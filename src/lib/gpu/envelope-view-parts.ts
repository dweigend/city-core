/**
 * Leaf-mode part meshes for `EnvelopeOverlay`: opaque/translucent panels, merged opaque `box`/`band`
 * relief, instanced 9-slice openings, translucent folded glass/membrane relief with crisp fold-edge
 * lines, root axis guides, floor-sampled inset mass mesh, and depth-cut scope selection.
 */

import {
	BufferAttribute,
	BufferGeometry,
	EdgesGeometry,
	type LineBasicNodeMaterial,
	LineSegments,
	type Material,
	Mesh,
	type MeshStandardNodeMaterial,
	type Object3D
} from 'three/webgpu';
import type { Envelope } from '../sim/envelope/envelope.ts';
import { reliefExtent } from '../sim/envelope/envelope-relief-math.ts';
import { type Scope, scopePoint } from '../sim/envelope/envelope-scope.ts';
import type { EnvelopeVolume } from '../sim/envelope/envelope-volume.ts';
import { buildVolumeGeometry } from './envelope-mass-geometry.ts';
import { buildOpeningMesh, OPENING_DEFAULTS } from './envelope-opening.ts';
import { buildReliefMesh } from './envelope-relief.ts';
import type { EnvelopeUniforms } from './envelope-style.ts';
import { buildPanelMesh } from './envelope-view-geometry.ts';
import { resolveShade } from './scope-debug-color.ts';

/** Materials shared by every leaf rebuild (owned and disposed by `EnvelopeOverlay`). */
export interface PartMaterials {
	readonly panel: MeshStandardNodeMaterial;
	readonly glassPanel: MeshStandardNodeMaterial;
	readonly relief: MeshStandardNodeMaterial;
	readonly opening: MeshStandardNodeMaterial;
	readonly glassRelief: MeshStandardNodeMaterial;
	readonly glassEdge: LineBasicNodeMaterial;
}

const CORE_GAP = 0.04;
const FOLD_EDGE_DEGREES = 14;
const AXIS_OFFSET = 0.05;
const AXIS_LENGTH = 1.8;
const AXIS_COLORS = [
	[0.85, 0.28, 0.23],
	[0.18, 0.62, 0.36],
	[0.17, 0.42, 0.69]
] as const;

/** Builds opaque + translucent leaf meshes (empty kinds and `void` leaves are skipped). */
export function buildPartMeshes(
	scopes: readonly Scope[],
	style: EnvelopeUniforms,
	materials: PartMaterials
): Object3D[] {
	const { panels, glassPanels, solids, glassSolids, openings } = partitionScopes(scopes, style);
	const out: Object3D[] = [];
	if (panels.length > 0) out.push(buildPanelMesh(materials.panel, panels, style, 0));
	if (glassPanels.length > 0) out.push(buildPanelMesh(materials.glassPanel, glassPanels, style, 0));
	if (solids.length > 0) {
		out.push(buildReliefMesh(materials.relief, solids, style, resolveShade));
	}
	if (openings.length > 0) {
		out.push(buildOpeningMesh(materials.opening, openings, style, resolveShade));
	}
	if (glassSolids.length > 0) {
		out.push(...buildGlassPass(glassSolids, style, materials));
	}
	return out;
}

/** Builds opaque + translucent panel meshes for a non-leaf depth cut. */
export function buildDepthMeshes(
	scopes: readonly Scope[],
	style: EnvelopeUniforms,
	materials: PartMaterials
): Object3D[] {
	const panels: Scope[] = [];
	const glassPanels: Scope[] = [];
	for (const scope of scopes) {
		(style.isTranslucent(scope.part?.material) ? glassPanels : panels).push(scope);
	}
	const out: Object3D[] = [];
	if (panels.length > 0) out.push(buildPanelMesh(materials.panel, panels, style));
	if (glassPanels.length > 0) out.push(buildPanelMesh(materials.glassPanel, glassPanels, style));
	return out;
}

/** Mass-core inset in meters behind the deepest recessed leaf. */
export function coreInset(scopes: readonly Scope[]): number {
	let deepest = 0;
	for (const scope of scopes) {
		const part = scope.part;
		const cosTilt = Math.hypot(scope.w[0], scope.w[2]);
		const normalLayerOffset = scope.context.layerOffset * cosTilt;
		if (part?.part === 'opening') {
			deepest = Math.max(deepest, (part.reveal ?? OPENING_DEFAULTS.reveal) - normalLayerOffset);
		} else if (part?.part === 'box' || part?.part === 'band') {
			deepest = Math.max(deepest, -(normalLayerOffset + reliefExtent(scope)[0]));
		}
	}
	return deepest + CORE_GAP;
}

/** Mass mesh: full smooth volume for depth cuts, or floor-sampled inset core for leaves. */
export function buildMassMesh(
	volume: EnvelopeVolume,
	inset: number,
	datum: number,
	floorHeight: number,
	material: Material
): Mesh {
	const mesh = new Mesh(buildVolumeGeometry(volume, inset, datum, floorHeight), material);
	mesh.castShadow = true;
	mesh.receiveShadow = true;
	return mesh;
}

/** Scopes for a `depth` choice: final leaves for `'leaves'`, else the clamped depth cut. */
export function activeScopes(envelope: Envelope, depth: 'leaves' | number): readonly Scope[] {
	if (depth === 'leaves') return envelope.scopes;
	const index = Math.min(envelope.levels.length - 1, Math.max(0, depth));
	return envelope.levels[index] ?? envelope.scopes;
}

/** Builds colored right-handed `(u=red, v=green, w=blue)` axis arrows at each root wall origin. */
export function buildAxisGeometry(roots: readonly Scope[]): BufferGeometry {
	const positions = new Float32Array(roots.length * 3 * 2 * 3);
	const colors = new Float32Array(roots.length * 3 * 2 * 3);
	let pOffset = 0;
	let cOffset = 0;
	for (const scope of roots) {
		const origin = scopePoint(scope, 0, 0, AXIS_OFFSET);
		const tips = [
			scopePoint(
				scope,
				Math.min(AXIS_LENGTH, Math.max(0.4, scope.context.span * 0.4)),
				0,
				AXIS_OFFSET
			),
			scopePoint(scope, 0, Math.min(AXIS_LENGTH, scope.size[1] * 0.4), AXIS_OFFSET),
			scopePoint(scope, 0, 0, AXIS_OFFSET + AXIS_LENGTH * 0.85)
		];
		for (let axis = 0; axis < 3; axis++) {
			pOffset = pushPair(positions, pOffset, origin, tips[axis]);
			cOffset = pushPair(colors, cOffset, AXIS_COLORS[axis], AXIS_COLORS[axis]);
		}
	}
	const geometry = new BufferGeometry();
	geometry.setAttribute('position', new BufferAttribute(positions, 3));
	geometry.setAttribute('color', new BufferAttribute(colors, 3));
	return geometry;
}

function partitionScopes(
	scopes: readonly Scope[],
	style: EnvelopeUniforms
): {
	panels: Scope[];
	glassPanels: Scope[];
	solids: Scope[];
	glassSolids: Scope[];
	openings: Scope[];
} {
	const panels: Scope[] = [];
	const glassPanels: Scope[] = [];
	const solids: Scope[] = [];
	const glassSolids: Scope[] = [];
	const openings: Scope[] = [];
	for (const scope of scopes) {
		const kind = scope.part?.part ?? 'panel';
		if (kind === 'void') continue;
		if (kind === 'opening') openings.push(scope);
		else if (kind === 'panel') {
			(style.isTranslucent(scope.part?.material) ? glassPanels : panels).push(scope);
		} else if (style.isTranslucent(scope.part?.material)) glassSolids.push(scope);
		else solids.push(scope);
	}
	return { panels, glassPanels, solids, glassSolids, openings };
}

function buildGlassPass(
	glassSolids: readonly Scope[],
	style: EnvelopeUniforms,
	materials: PartMaterials
): Object3D[] {
	const glass = buildReliefMesh(materials.glassRelief, glassSolids, style, resolveShade, {
		translucent: true
	});
	glass.renderOrder = 2;
	const edges = new LineSegments(
		new EdgesGeometry(glass.geometry, FOLD_EDGE_DEGREES),
		materials.glassEdge
	);
	edges.renderOrder = 3;
	return [glass, edges];
}

function pushPair(
	target: Float32Array,
	offset: number,
	first: readonly [number, number, number],
	second: readonly [number, number, number]
): number {
	target.set(first, offset);
	target.set(second, offset + 3);
	return offset + 6;
}
