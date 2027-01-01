/** Draws rule-based Envelopes with structural geometry and live visibility and chroma (A8). */

import * as THREE from 'three/webgpu';
import type { Envelope } from '../sim/envelope/envelope.ts';
import type { Scope } from '../sim/envelope/envelope-scope.ts';
import { buildMassMesh } from './envelope-mass-geometry.ts';
import { EnvelopeSpectrumDraw } from './envelope-spectrum.ts';
import type { EnvelopeUniforms } from './envelope-style.ts';
import { buildWireGeometry } from './envelope-view-geometry.ts';
import * as view from './envelope-view-parts.ts';

/** Materials shared by every discrete draw of one overlay. */
export interface OverlayMaterials extends view.PartMaterials {
	readonly mass: THREE.MeshStandardNodeMaterial;
	readonly wire: THREE.LineBasicNodeMaterial;
	readonly axis: THREE.LineBasicNodeMaterial;
}

/** Owns one Envelope's geometry. The overlay retains ownership of the shared materials. */
export class EnvelopeDraw {
	private readonly group = new THREE.Group();
	private readonly parts = new THREE.Group();
	private massMesh?: THREE.Mesh;
	private wireLines?: THREE.LineSegments;
	private axisLines?: THREE.LineSegments;
	private spectrum?: EnvelopeSpectrumDraw;
	private roots?: readonly Scope[];
	private scopes?: readonly Scope[];
	private version = -1;
	private castsMass = false;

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

	/** Applies live state and rebuilds on a new geometry version; reports changed shadow casters. */
	track(node: Envelope, style: EnvelopeUniforms): boolean {
		const castsMass = style.visible && style.mass;
		const changed = this.version !== style.geometryVersion || castsMass !== this.castsMass;
		this.castsMass = castsMass;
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
		return changed;
	}

	/** Detaches the draw and releases each owned geometry once, even on repeated teardown. */
	dispose(): void {
		this.clearParts();
		this.spectrum?.dispose();
		this.spectrum = undefined;
		disposeRenderable(this.axisLines);
		this.axisLines = undefined;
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
		this.massMesh = undefined;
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
