/** Draws Space cells, seam portals and optional ceiling contours for each scene. */

import { context, highpModelViewMatrix, vertexColor } from 'three/tsl';
import * as THREE from 'three/webgpu';
import type { CityScene } from '../sim/city-scene.ts';
import { sceneRoots } from '../sim/scene-query.ts';
import type { CeilingOptions } from '../sim/space/ceiling.ts';
import { Space } from '../sim/space/space.ts';
import type { SpaceComplex } from '../sim/space/space-complex.ts';
import { CeilingContours, headlessUniformBytes } from './ceiling-contours.ts';
import { buildSpaceGeometries, type SpaceGeometries } from './space-geometry.ts';
import { SpaceStyleUniforms } from './space-style.ts';

/** sRGB portal tint, material response, polygon offsets and draw order of the three passes. */
const look = {
	portal: 0x2a9d8f,
	portalOpacity: 0.42,
	roughness: 0.82,
	volumeOffset: 1,
	order: { lattice: 0, volumes: 1, portals: 2 }
} as const;

const drawKeys = ['lattice', 'volumes', 'portals'] as const;

interface SpaceDraws {
	readonly group: THREE.Group;
	readonly lattice: THREE.LineSegments<THREE.BufferGeometry, THREE.LineBasicNodeMaterial>;
	readonly volumes: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardNodeMaterial>;
	readonly portals: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicNodeMaterial>;
}

interface RootSnapshot {
	readonly complex: SpaceComplex;
	readonly ceiling: Required<CeilingOptions> | undefined;
	contours?: CeilingContours;
}

/**
 * A8 cadence: cell buffers follow complex snapshots, and ceiling edits update uniforms.
 * Each contour belongs to its root. Switches, opacity and sections remain renderer-local.
 */
export class SpaceOverlay {
	/** Live switches and uniforms, retained across scenes and rebuilds. */
	readonly style = new SpaceStyleUniforms();
	private complexes: readonly SpaceComplex[] = [];
	private city?: CityScene;
	private roots = new Map<Space, RootSnapshot>();
	private draws?: SpaceDraws;

	/** Accepts an active backend uniform-byte budget, queried when a contour is mounted. */
	constructor(private readonly uniformBytes: () => number = () => headlessUniformBytes) {}

	/** Reads the snapshots of all Space roots and rebuilds buffers when any reference changed. */
	sync(scene: THREE.Scene, city: CityScene): void {
		if (this.city && this.city !== city) this.dispose();
		this.city = city;
		const spaces = [...sceneRoots(city, Space)];
		if (!spaces.length) {
			this.dispose();
			return;
		}
		this.prune(new Set(spaces));
		const roots = new Map(spaces.map((space) => [space, this.snapshot(space)]));
		const complexes = Array.from(roots.values(), ({ complex }) => complex);
		if (!this.draws || !sameSnapshots(complexes, this.complexes))
			this.mount(scene, buildSpaceGeometries(complexes));
		this.roots = roots;
		this.complexes = complexes;
	}

	/** Applies live switches and the current draft without rebuilding cell geometry. */
	track(): void {
		const preview = this.style.ceilingPreview;
		if (preview && !this.roots.has(preview.space)) this.style.ceilingPreview = null;
		if (!this.draws) return;
		const { group, lattice, volumes, portals } = this.draws;
		group.visible = this.style.visible;
		lattice.visible = this.style.lattice && hasPrimitives(lattice.geometry);
		volumes.visible =
			this.style.volumes && this.style.opacity > 0 && hasPrimitives(volumes.geometry);
		portals.visible = this.style.seamPortals && hasPrimitives(portals.geometry);
		for (const [space, snapshot] of this.roots) {
			const ceiling = preview?.space === space ? preview.ceiling : snapshot.ceiling;
			this.trackContour(snapshot, group, ceiling);
		}
	}

	/** Removes the group and releases its buffers and materials. Safe to repeat. */
	dispose(): void {
		this.city = undefined;
		this.prune();
		if (!this.draws) return;
		this.draws.group.removeFromParent();
		for (const key of drawKeys) {
			this.draws[key].geometry.dispose();
			this.draws[key].material.dispose();
		}
		this.draws = undefined;
		this.complexes = [];
	}

	private snapshot(space: Space): RootSnapshot {
		return { ...this.roots.get(space), complex: space.complex, ceiling: space.ceiling };
	}

	private prune(retained?: ReadonlySet<Space>): void {
		const preview = this.style.ceilingPreview;
		if (preview && !retained?.has(preview.space)) this.style.ceilingPreview = null;
		for (const [space, { contours }] of this.roots) {
			if (retained?.has(space)) continue;
			contours?.dispose();
			this.roots.delete(space);
		}
	}

	private trackContour(
		snapshot: RootSnapshot,
		group: THREE.Group,
		ceiling: Required<CeilingOptions> | undefined
	): void {
		if (!this.style.visible || !this.style.ceilingContours || !ceiling) {
			snapshot.contours?.hide();
			return;
		}
		if (!snapshot.contours) {
			snapshot.contours = new CeilingContours(this.style, this.uniformBytes());
			group.add(snapshot.contours.mesh);
		}
		snapshot.contours.update(ceiling, snapshot.complex.footprintBounds);
	}

	/** Swaps the buffers of retained draws, or creates the draws on first use. */
	private mount(scene: THREE.Scene, geometries: SpaceGeometries): void {
		if (!this.draws) {
			this.draws = createDraws(this.style, geometries);
			scene.add(this.draws.group);
			return;
		}
		for (const key of drawKeys) {
			this.draws[key].geometry.dispose();
			this.draws[key].geometry = geometries[key];
		}
	}
}

/** Unlit ink lines, lit depth-writing volumes and teal portals, all cut by sections. */
function createDraws(style: SpaceStyleUniforms, geometries: SpaceGeometries): SpaceDraws {
	const lines = new THREE.LineBasicNodeMaterial({ fog: false });
	lines.colorNode = vertexColor();
	lines.maskNode = style.sectionMask();
	const solids = new THREE.MeshStandardNodeMaterial({ fog: false, roughness: look.roughness });
	Object.assign(solids, {
		transparent: true,
		depthTest: true,
		depthWrite: true,
		side: THREE.DoubleSide,
		polygonOffset: true,
		polygonOffsetFactor: look.volumeOffset
	});
	solids.colorNode = vertexColor();
	solids.opacityNode = style.opacityNode;
	solids.maskNode = style.sectionMask();
	const teal = new THREE.MeshBasicNodeMaterial({ fog: false, color: look.portal });
	Object.assign(teal, {
		transparent: true,
		opacity: look.portalOpacity,
		depthTest: true,
		depthWrite: false,
		side: THREE.DoubleSide
	});
	teal.maskNode = style.sectionMask();
	for (const material of [lines, solids, teal]) {
		material.contextNode = context({ modelViewMatrix: highpModelViewMatrix });
	}
	const lattice = new THREE.LineSegments(geometries.lattice, lines);
	const volumes = new THREE.Mesh(geometries.volumes, solids);
	const portals = new THREE.Mesh(geometries.portals, teal);
	const draws = { lattice, volumes, portals };
	for (const key of drawKeys) draws[key].renderOrder = look.order[key];
	return { group: new THREE.Group().add(lattice, volumes, portals), ...draws };
}

function sameSnapshots(next: readonly SpaceComplex[], previous: readonly SpaceComplex[]): boolean {
	return next.length === previous.length && next.every((complex, i) => complex === previous[i]);
}

function hasPrimitives(geometry: THREE.BufferGeometry): boolean {
	return (geometry.index?.count ?? 0) > 0;
}
