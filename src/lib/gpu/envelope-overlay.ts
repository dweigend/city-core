/**
 * Owns the WebGPU draws for all `Envelope` nodes inside a watched `CityScene` (A5, A8).
 * Rebuilds buffers only when an `Envelope` snapshot identity or `style.geometryVersion` changes;
 * palette color/pattern edits and visibility toggles update live in `track()` with zero rebuilds.
 */

import { attribute } from 'three/tsl';
import {
	Group,
	LineBasicNodeMaterial,
	LineSegments,
	type Mesh,
	MeshStandardNodeMaterial,
	type Object3D,
	type Scene
} from 'three/webgpu';
import type { CityScene } from '../sim/city-scene.ts';
import { Envelope } from '../sim/envelope/envelope.ts';
import type { Scope } from '../sim/envelope/envelope-scope.ts';
import { createOpeningMaterial } from './envelope-opening.ts';
import { EnvelopeUniforms } from './envelope-style.ts';
import { buildWireGeometry, createPanelMaterial } from './envelope-view-geometry.ts';
import {
	activeScopes,
	buildAxisGeometry,
	buildDepthMeshes,
	buildMassMesh,
	buildPartMeshes,
	coreInset,
	type PartMaterials
} from './envelope-view-parts.ts';

interface OverlayMaterials extends PartMaterials {
	readonly mass: MeshStandardNodeMaterial;
	readonly wire: LineBasicNodeMaterial;
	readonly axis: LineBasicNodeMaterial;
}

interface EnvelopeDraw {
	readonly group: Group;
	readonly parts: Group;
	massMesh: Mesh | null;
	wireLines: LineSegments | null;
	axisLines: LineSegments | null;
	lastRoots: readonly Scope[] | null;
	lastScopes: readonly Scope[] | null;
	lastVersion: number;
}

/** Manages instanced panel/opening, relief, mass, wireframe, and axis draws for `Envelope` nodes. */
export class EnvelopeOverlay {
	/** Live A8 appearance controls and `uniformArray` palette, retained across scenes. */
	readonly style = new EnvelopeUniforms();

	private readonly draws = new Map<Envelope, EnvelopeDraw>();
	private materials: OverlayMaterials | null = null;
	private stage: Scene | null = null;
	private source: CityScene | null = null;
	private lastVersion = -1;

	/** Syncs all `Envelope` nodes inside `scene` (including nested groups) on structural changes. */
	sync(stage: Scene, scene: CityScene): void {
		if (this.source && this.source !== scene) this.clearDraws();
		this.stage = stage;
		this.source = scene;
		const active = new Set<Envelope>();
		scene.traverse((node) => {
			if (node instanceof Envelope) active.add(node);
		});
		for (const [node] of this.draws) {
			if (!active.has(node)) this.removeDraw(node);
		}
		if (active.size === 0) return;
		const mats = this.ensureMaterials();
		const version = this.style.geometryVersion;
		for (const node of active) this.syncNode(stage, node, mats, version);
		this.lastVersion = version;
	}

	/** Applies live visibility switches and handles `depth`/translucency changes cleanly (A8). */
	track(): void {
		const version = this.style.geometryVersion;
		if (version !== this.lastVersion && this.stage && this.draws.size > 0) {
			const mats = this.ensureMaterials();
			for (const node of this.draws.keys()) this.syncNode(this.stage, node, mats, version);
			this.lastVersion = version;
		}
		const { visible, mass, parts, wireframe, axes } = this.style;
		for (const draw of this.draws.values()) {
			draw.group.visible = visible;
			if (draw.massMesh) draw.massMesh.visible = mass;
			draw.parts.visible = parts;
			if (draw.wireLines) draw.wireLines.visible = wireframe;
			if (draw.axisLines) draw.axisLines.visible = axes;
		}
	}

	/** Idempotently releases all Envelope geometries, render objects, and shared materials. */
	dispose(): void {
		this.source = null;
		this.stage = null;
		this.clearDraws();
		if (!this.materials) return;
		const mats = this.materials;
		this.materials = null;
		const all = [
			mats.mass,
			mats.panel,
			mats.glassPanel,
			mats.relief,
			mats.opening,
			mats.glassRelief,
			mats.glassEdge,
			mats.wire,
			mats.axis
		];
		for (const mat of all) mat.dispose();
	}

	private ensureMaterials(): OverlayMaterials {
		if (this.materials) return this.materials;
		const uv = attribute('surfaceUV', 'vec2');
		this.materials = {
			mass: new MeshStandardNodeMaterial({ color: 0xd8cfc4, roughness: 0.9, flatShading: true }),
			panel: createPanelMaterial(this.style),
			glassPanel: createPanelMaterial(this.style, true),
			relief: this.style.createMaterial({ uv }),
			opening: createOpeningMaterial(this.style),
			glassRelief: this.style.createMaterial({ uv, translucent: true }),
			glassEdge: new LineBasicNodeMaterial({ color: 0xffffff, transparent: true, opacity: 0.55 }),
			wire: new LineBasicNodeMaterial({ color: 0x1f2a33 }),
			axis: new LineBasicNodeMaterial({ vertexColors: true })
		};
		return this.materials;
	}

	private syncNode(stage: Scene, node: Envelope, mats: OverlayMaterials, version: number): void {
		let draw = this.draws.get(node);
		if (!draw) {
			draw = createDraw(stage);
			this.draws.set(node, draw);
		}
		const roots = node.roots;
		if (draw.lastRoots !== roots) {
			disposeRenderable(draw.axisLines);
			draw.axisLines =
				roots.length > 0 ? new LineSegments(buildAxisGeometry(roots), mats.axis) : null;
			if (draw.axisLines) draw.group.add(draw.axisLines);
			draw.lastRoots = roots;
		}
		const scopes = node.scopes;
		if (draw.lastScopes === scopes && draw.lastVersion === version) return;
		rebuildScopes(draw, node, this.style, mats);
		draw.lastScopes = scopes;
		draw.lastVersion = version;
	}

	private clearDraws(): void {
		for (const node of [...this.draws.keys()]) this.removeDraw(node);
	}

	private removeDraw(node: Envelope): void {
		const draw = this.draws.get(node);
		if (!draw) return;
		clearScopeObjects(draw);
		disposeRenderable(draw.axisLines);
		draw.axisLines = null;
		draw.group.removeFromParent();
		this.draws.delete(node);
	}
}

function createDraw(stage: Scene): EnvelopeDraw {
	const group = new Group();
	const parts = new Group();
	group.add(parts);
	stage.add(group);
	return {
		group,
		parts,
		massMesh: null,
		wireLines: null,
		axisLines: null,
		lastRoots: null,
		lastScopes: null,
		lastVersion: -1
	};
}

function rebuildScopes(
	draw: EnvelopeDraw,
	node: Envelope,
	style: EnvelopeUniforms,
	mats: OverlayMaterials
): void {
	clearScopeObjects(draw);
	const leaves = style.depth === 'leaves';
	const scopes = activeScopes(node, style.depth);
	const inset = leaves ? coreInset(scopes) : 0;
	draw.massMesh = buildMassMesh(node.volume, inset, node.datum, node.floorHeight, mats.mass);
	draw.group.add(draw.massMesh);
	if (scopes.length === 0) return;
	const meshes = leaves
		? buildPartMeshes(scopes, style, mats)
		: buildDepthMeshes(scopes, style, mats);
	if (meshes.length > 0) draw.parts.add(...meshes);
	draw.wireLines = new LineSegments(buildWireGeometry(scopes), mats.wire);
	draw.group.add(draw.wireLines);
}

function clearScopeObjects(draw: EnvelopeDraw): void {
	for (const child of [...draw.parts.children]) disposeRenderable(child);
	disposeRenderable(draw.wireLines);
	disposeRenderable(draw.massMesh);
	draw.massMesh = null;
	draw.wireLines = null;
}

function disposeRenderable(object: Object3D | null): void {
	if (!object) return;
	object.removeFromParent();
	// Fires Object3D#dispose so WebGPU RenderObject releases its material/object listeners.
	object.dispose();
	if ('geometry' in object) (object as Mesh | LineSegments).geometry.dispose();
}
