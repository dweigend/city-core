/** Draws every root Space of a scene as cell lattice, solid volumes and translucent seam portals. */

import { context, highpModelViewMatrix, vertexColor } from 'three/tsl';
import * as THREE from 'three/webgpu';
import type { CityScene } from '../sim/city-scene.ts';
import { Space } from '../sim/space/space.ts';
import type { SpaceComplex } from '../sim/space/space-complex.ts';
import { buildSpaceGeometries, type SpaceGeometries } from './space-geometry.ts';
import { SpaceStyleUniforms } from './space-style.ts';

/** sRGB portal tint, material response, polygon offsets and draw order of the three passes. */
const look = {
	portal: 0x2a9d8f,
	portalOpacity: 0.42,
	roughness: 0.82,
	volumeOffset: 1,
	portalOffset: -1,
	order: { lattice: 0, volumes: 1, portals: 2 }
} as const;

interface SpaceDraws {
	readonly group: THREE.Group;
	readonly lattice: THREE.LineSegments<THREE.BufferGeometry, THREE.LineBasicNodeMaterial>;
	readonly volumes: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardNodeMaterial>;
	readonly portals: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicNodeMaterial>;
}

/**
 * A8 cadence: buffers are rebuilt only when a root Space publishes a new complex snapshot.
 * Switches gate the three draws per frame; opacity and section planes are uniforms.
 */
export class SpaceOverlay {
	/** Live switches and uniforms, retained across scenes and rebuilds. */
	readonly style = new SpaceStyleUniforms();
	private complexes: readonly SpaceComplex[] = [];
	private draws?: SpaceDraws;

	/** Reads the snapshots of direct Space children and rebuilds buffers when any reference changed. */
	sync(scene: THREE.Scene, city: CityScene): void {
		const complexes = city.children
			.filter((child): child is Space => child instanceof Space)
			.map((space) => space.complex);
		if (!complexes.length) return void this.dispose();
		if (this.draws && sameSnapshots(complexes, this.complexes)) return;
		this.mount(scene, buildSpaceGeometries(complexes));
		this.complexes = complexes;
	}

	/** Per frame without uploads: applies the live switches and skips draws without primitives. */
	track(): void {
		if (!this.draws) return;
		const { group, lattice, volumes, portals } = this.draws;
		group.visible = this.style.visible;
		lattice.visible = this.style.lattice && hasPrimitives(lattice.geometry);
		volumes.visible = this.style.volumes && hasPrimitives(volumes.geometry);
		portals.visible = this.style.seamPortals && hasPrimitives(portals.geometry);
	}

	/** Removes the group and releases its buffers and materials. Safe to repeat. */
	dispose(): void {
		if (!this.draws) return;
		const { group, lattice, volumes, portals } = this.draws;
		group.removeFromParent();
		for (const draw of [lattice, volumes, portals]) {
			draw.geometry.dispose();
			draw.material.dispose();
		}
		this.draws = undefined;
		this.complexes = [];
	}

	/** Swaps the buffers of retained draws, or creates the draws on first use. */
	private mount(scene: THREE.Scene, geometries: SpaceGeometries): void {
		if (!this.draws) {
			this.draws = createDraws(this.style, geometries);
			scene.add(this.draws.group);
			return;
		}
		const { lattice, volumes, portals } = this.draws;
		lattice.geometry.dispose();
		volumes.geometry.dispose();
		portals.geometry.dispose();
		lattice.geometry = geometries.lattice;
		volumes.geometry = geometries.volumes;
		portals.geometry = geometries.portals;
	}
}

/** Unlit ink lines, lit translucent volumes and an offset teal portal layer, all cut by sections. */
function createDraws(style: SpaceStyleUniforms, geometries: SpaceGeometries): SpaceDraws {
	const lines = new THREE.LineBasicNodeMaterial({ fog: false });
	lines.colorNode = vertexColor();
	lines.maskNode = style.sectionMask();
	const solids = new THREE.MeshStandardNodeMaterial({ fog: false, roughness: look.roughness });
	Object.assign(solids, { transparent: true, depthWrite: false, side: THREE.DoubleSide });
	Object.assign(solids, { polygonOffset: true, polygonOffsetFactor: look.volumeOffset });
	solids.colorNode = vertexColor();
	solids.opacityNode = style.opacityNode;
	solids.maskNode = style.sectionMask();
	const teal = new THREE.MeshBasicNodeMaterial({ fog: false, color: look.portal });
	Object.assign(teal, { transparent: true, opacity: look.portalOpacity, depthWrite: false });
	Object.assign(teal, { side: THREE.DoubleSide, polygonOffset: true });
	teal.polygonOffsetFactor = look.portalOffset;
	teal.maskNode = style.sectionMask();
	for (const material of [lines, solids, teal]) {
		material.contextNode = context({ modelViewMatrix: highpModelViewMatrix });
	}
	const lattice = new THREE.LineSegments(geometries.lattice, lines);
	const volumes = new THREE.Mesh(geometries.volumes, solids);
	const portals = new THREE.Mesh(geometries.portals, teal);
	lattice.renderOrder = look.order.lattice;
	volumes.renderOrder = look.order.volumes;
	portals.renderOrder = look.order.portals;
	return { group: new THREE.Group().add(lattice, volumes, portals), lattice, volumes, portals };
}

function sameSnapshots(next: readonly SpaceComplex[], previous: readonly SpaceComplex[]): boolean {
	return next.length === previous.length && next.every((complex, i) => complex === previous[i]);
}

function hasPrimitives(geometry: THREE.BufferGeometry): boolean {
	return (geometry.index?.count ?? 0) > 0;
}
