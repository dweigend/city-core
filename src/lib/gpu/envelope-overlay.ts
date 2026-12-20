/** Owns per-Envelope draws and shared materials. Visibility and grammar overrides are live (A8). */

import { attribute } from 'three/tsl';
import * as THREE from 'three/webgpu';
import type { CityScene } from '../sim/city-scene.ts';
import { Envelope } from '../sim/envelope/envelope.ts';
import type { Scope } from '../sim/envelope/envelope-scope.ts';
import { buildMassMesh } from './envelope-mass-geometry.ts';
import { createOpeningMaterial } from './envelope-opening.ts';
import { EnvelopeSpectrumDraw } from './envelope-spectrum.ts';
import { EnvelopeUniforms } from './envelope-style.ts';
import { buildWireGeometry, createPanelMaterial } from './envelope-view-geometry.ts';
import * as view from './envelope-view-parts.ts';
import { FacadeDraw } from './facade-draw.ts';

interface OverlayMaterials extends view.PartMaterials {
	readonly mass: THREE.MeshStandardNodeMaterial;
	readonly wire: THREE.LineBasicNodeMaterial;
	readonly axis: THREE.LineBasicNodeMaterial;
}

/** Synchronizes the Envelope subtree; nodes with a `facade` draw through their grammar. */
export class EnvelopeOverlay {
	readonly style = new EnvelopeUniforms();
	private readonly draws = new Map<Envelope, EnvelopeDraw | FacadeDraw>();
	private materials: OverlayMaterials | null = null;
	private source: CityScene | null = null;

	/** Reconciles node ownership and structural changes, including nested groups. */
	sync(stage: THREE.Scene, scene: CityScene): void {
		if (this.source !== scene) this.clearDraws();
		this.source = scene;
		const active = new Set<Envelope>();
		scene.traverse((node) => {
			if (node instanceof Envelope) active.add(node);
		});
		for (const [node, draw] of this.draws) {
			if (active.has(node)) continue;
			draw.dispose();
			this.draws.delete(node);
		}
		for (const node of active) this.drawFor(stage, node).sync(node, this.style);
	}

	/** Applies A8 draw switches, depth changes and live color overrides. */
	track(): void {
		for (const [node, draw] of this.draws) {
			if (draw instanceof FacadeDraw) draw.track(this.style);
			else draw.track(node, this.style);
		}
	}

	/** Idempotently releases all draws and shared materials. */
	dispose(): void {
		this.clearDraws();
		this.source = null;
		for (const material of Object.values(this.materials ?? {})) material.dispose();
		this.materials = null;
	}

	/** Keeps a draw while its kind matches; a changed `facade` swaps the draw. */
	private drawFor(stage: THREE.Scene, node: Envelope): EnvelopeDraw | FacadeDraw {
		const draw = this.draws.get(node);
		if (draw && (draw instanceof FacadeDraw ? draw.facade : undefined) === node.facade) return draw;
		draw?.dispose();
		this.materials ??= this.createMaterials();
		const next = node.facade
			? new FacadeDraw(stage, node.facade, this.materials)
			: new EnvelopeDraw(stage, this.materials);
		this.draws.set(node, next);
		return next;
	}

	private clearDraws(): void {
		for (const draw of this.draws.values()) draw.dispose();
		this.draws.clear();
	}

	private createMaterials(): OverlayMaterials {
		const uv = attribute('surfaceUV', 'vec2');
		return {
			mass: new THREE.MeshStandardNodeMaterial({
				color: 0xd8cfc4,
				roughness: 0.9,
				flatShading: true
			}),
			panel: createPanelMaterial(this.style),
			glassPanel: createPanelMaterial(this.style, true),
			relief: this.style.createMaterial({ uv }),
			opening: createOpeningMaterial(this.style),
			glassRelief: this.style.createMaterial({ uv, translucent: true }),
			glassEdge: new THREE.LineBasicNodeMaterial({
				color: 0xffffff,
				transparent: true,
				opacity: 0.55
			}),
			wire: new THREE.LineBasicNodeMaterial({ color: 0x1f2a33 }),
			axis: new THREE.LineBasicNodeMaterial({ vertexColors: true })
		};
	}
}

class EnvelopeDraw {
	private readonly group = new THREE.Group();
	private readonly parts = new THREE.Group();
	private massMesh?: THREE.Mesh;
	private wireLines?: THREE.LineSegments;
	private axisLines?: THREE.LineSegments;
	private spectrum?: EnvelopeSpectrumDraw;
	private roots?: readonly Scope[];
	private scopes?: readonly Scope[];
	private version = -1;

	/** Attaches the node's persistent groups to the stage. */
	constructor(
		stage: THREE.Scene,
		private readonly mats: OverlayMaterials
	) {
		this.group.add(this.parts);
		stage.add(this.group);
	}

	/** Refreshes guides on root changes and geometry only on structural edits. */
	sync(node: Envelope, style: EnvelopeUniforms): void {
		const rootsChanged = node.roots !== this.roots;
		if (rootsChanged) {
			disposeRenderable(this.axisLines);
			this.roots = node.roots;
			this.axisLines = new THREE.LineSegments(view.buildAxisGeometry(this.roots), this.mats.axis);
			this.group.add(this.axisLines);
		}
		const scopes = view.activeScopes(node, style.depth);
		const changed = this.version !== style.geometryVersion;
		if (!changed && this.scopes === scopes) return;
		const partition = style.depth === 'leaves' ? view.partitionScopes(scopes, style) : null;
		const layout = this.updateSpectrum(node, partition?.spectrum ?? []);
		const reuse =
			!layout && !changed && !rootsChanged && this.scopes && sameDiscreteParts(scopes, this.scopes);
		this.scopes = scopes;
		this.version = style.geometryVersion;
		if (reuse) return;
		this.clearParts();
		const inset = partition ? view.coreInset(scopes) : 0;
		this.massMesh = buildMassMesh(node, inset, this.mats.mass, !!this.spectrum);
		this.group.add(this.massMesh);
		if (!scopes.length) return;
		const meshes = partition
			? view.buildPartMeshes(partition, style, this.mats)
			: view.buildDepthMeshes(scopes, style, this.mats);
		if (meshes.length) this.parts.add(...meshes);
		this.wireLines = new THREE.LineSegments(buildWireGeometry(scopes), this.mats.wire);
		this.group.add(this.wireLines);
	}

	/** Applies live state without touching vertex data. */
	track(node: Envelope, style: EnvelopeUniforms): void {
		if (this.version !== style.geometryVersion) this.sync(node, style);
		this.group.visible = style.visible;
		if (this.massMesh) this.massMesh.visible = style.mass;
		this.parts.visible = style.parts;
		if (this.wireLines) this.wireLines.visible = style.wireframe;
		if (this.axisLines) this.axisLines.visible = style.axes;
		if (this.spectrum) {
			this.spectrum.mesh.visible = style.parts;
			this.spectrum.uChroma.value = style.overrides.chroma ?? this.spectrum.nodeChroma;
		}
	}

	/** Releases node-owned geometry and detaches the draw. */
	dispose(): void {
		this.clearParts();
		this.spectrum?.dispose();
		disposeRenderable(this.axisLines);
		this.group.removeFromParent();
	}

	private updateSpectrum(node: Envelope, cells: readonly Scope[]): boolean {
		if (!cells.length) {
			this.spectrum?.dispose();
			this.spectrum = undefined;
			return true;
		}
		if (!this.spectrum) {
			this.spectrum = new EnvelopeSpectrumDraw();
			this.group.add(this.spectrum.mesh);
		}
		return this.spectrum.update(node, cells);
	}

	private clearParts(): void {
		for (const child of [...this.parts.children]) disposeRenderable(child);
		disposeRenderable(this.wireLines);
		disposeRenderable(this.massMesh);
		this.wireLines = undefined;
	}
}

function sameDiscreteParts(scopes: readonly Scope[], last: readonly Scope[]): boolean {
	if (scopes.length !== last.length) return false;
	return scopes.every((scope, i) => {
		if (scope.part?.part === 'spectrum') return last[i].part?.part === 'spectrum';
		return JSON.stringify(scope) === JSON.stringify(last[i]);
	});
}

function disposeRenderable(object?: THREE.Object3D): void {
	if (!object) return;
	object.removeFromParent();
	object.dispose();
	if ('geometry' in object) (object as THREE.Mesh | THREE.LineSegments).geometry.dispose();
}
